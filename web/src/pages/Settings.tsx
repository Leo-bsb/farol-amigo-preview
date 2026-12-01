import { useEffect, useMemo, useState } from "react";
import type {
  ImportPreviewResponse,
  ScoreWeights,
  SettingsResponse,
} from "@shared/contracts";
import {
  Building2,
  CircleCheck,
  CloudUpload,
  FileSpreadsheet,
  Info,
  LoaderCircle,
  MapPin,
  ShieldCheck,
  TriangleAlert,
  Users,
  X,
} from "lucide-react";
import { BillingSection } from "@/components/BillingSection";
import { EmptyState } from "@/components/EmptyState";
import { EmailSettingsSection } from "@/components/EmailSettingsSection";
import { PageHeader } from "@/components/PageHeader";
import { RiskBadge } from "@/components/RiskBadge";
import { Skeleton } from "@/components/Skeleton";
import { commitImport, errorMessage, getSettings, previewImport, updateWeights } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useAsync, usePageTitle, useToast } from "@/lib/hooks";
import { formatDateShort, formatNumber, relativeTime } from "@/lib/format";

const WEIGHT_FIELDS: {
  key: keyof ScoreWeights;
  label: string;
  hint: string;
}[] = [
  { key: "recency", label: "Dias sem aparecer", hint: "Sumiu por muitos dias seguidos" },
  { key: "frequencyDrop", label: "Queda de frequência", hint: "Ritmo de check-ins caiu" },
  { key: "payment", label: "Atraso de pagamento", hint: "Parcela atrasada ou falhando" },
  { key: "tenure", label: "Tempo de casa", hint: "Aluno novo, vínculo ainda curto" },
  { key: "scheduleChange", label: "Troca de horário", hint: "Mudou de turma ou horário" },
  { key: "assessment", label: "Avaliação vencida", hint: "Reavaliação fora do prazo" },
];

const MAPPING_FIELDS: { key: keyof ImportPreviewResponse["mapping"]; label: string }[] = [
  { key: "name", label: "Aluno" },
  { key: "email", label: "E-mail" },
  { key: "phone", label: "Telefone" },
  { key: "planName", label: "Plano" },
  { key: "planValue", label: "Valor" },
  { key: "joinedAt", label: "Entrada" },
  { key: "lastVisitAt", label: "Última visita" },
];

export function Settings() {
  usePageTitle("Ajustes");
  const settings = useAsync(() => getSettings(), []);
  const toast = useToast();
  const data = settings.data;

  const [weights, setWeights] = useState<ScoreWeights | null>(null);
  const [combo, setCombo] = useState(1.2);
  const [thresholds, setThresholds] = useState({ high: 70, mid: 45 });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [csv, setCsv] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportPreviewResponse | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [committing, setCommitting] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  useEffect(() => {
    if (!data) return;
    setWeights({ ...data.weights });
    setCombo(data.comboMultiplier);
    setThresholds({ ...data.thresholds });
  }, [data]);

  const sum = weights ? Object.values(weights).reduce((total, value) => total + value, 0) : 0;
  const sumValid = sum === 100;
  const thresholdsValid =
    thresholds.high > thresholds.mid && thresholds.high <= 100 && thresholds.mid >= 0;
  const comboValid = combo >= 1 && combo <= 1.5;
  const canSave = sumValid && thresholdsValid && comboValid;

  const history = useMemo(
    () =>
      [...(data?.importHistory ?? [])].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      ),
    [data],
  );

  async function save() {
    if (!weights || !canSave) return;
    setSaving(true);
    setSaveError(null);
    try {
      const result: SettingsResponse = await updateWeights({
        weights,
        comboMultiplier: combo,
        thresholds,
      });
      settings.setData(result);
      toast.push("Pesos salvos. Os scores da base foram recalculados.", "success");
    } catch (cause) {
      const message = errorMessage(cause);
      setSaveError(message);
      toast.push(message, "error");
    } finally {
      setSaving(false);
    }
  }

  async function runPreview(name: string, text: string) {
    setPreviewing(true);
    setImportError(null);
    try {
      const result = await previewImport(name, text);
      setPreview(result);
    } catch (cause) {
      setImportError(errorMessage(cause));
    } finally {
      setPreviewing(false);
    }
  }

  function handleFile(file: File) {
    if (!file.name.toLowerCase().endsWith(".csv")) {
      setImportError("Escolha um arquivo .csv exportado pelo seu sistema.");
      setPreview(null);
      setCsv(null);
      setFileName(null);
      return;
    }
    setFileName(file.name);
    setPreview(null);
    setImportError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === "string" ? reader.result : "";
      if (!text.trim()) {
        setImportError("O arquivo está vazio. Exporte o CSV novamente.");
        return;
      }
      setCsv(text);
      void runPreview(file.name, text);
    };
    reader.onerror = () => {
      setImportError("Não foi possível ler o arquivo. Tente salvar o CSV de novo.");
    };
    reader.readAsText(file, "utf-8");
  }

  async function commit() {
    if (!preview || !csv) return;
    setCommitting(true);
    setImportError(null);
    try {
      const result = await commitImport(preview.fileName, csv);
      toast.push(
        `${formatNumber(result.inserted)} inseridos · ${formatNumber(
          result.updated,
        )} atualizados · ${formatNumber(result.skipped)} ignorados.`,
        result.skipped > 0 ? "info" : "success",
      );
      setPreview(null);
      setCsv(null);
      setFileName(null);
      settings.reload();
    } catch (cause) {
      const message = errorMessage(cause);
      setImportError(message);
      toast.push(message, "error");
    } finally {
      setCommitting(false);
    }
  }

  if (settings.error && !data) {
    return (
      <div className="animate-rise">
        <PageHeader title="Ajustes" subtitle="Calibre o Farol para o seu negócio." />
        <div className="card mt-5">
          <EmptyState
            icon={<TriangleAlert size={18} aria-hidden="true" />}
            title="Não foi possível carregar os ajustes"
            description={settings.error}
            action={
              <button type="button" className="btn btn-primary btn-sm" onClick={settings.reload}>
                Tentar de novo
              </button>
            }
          />
        </div>
      </div>
    );
  }

  const loading = settings.loading && !data;

  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="Conta · calibração"
        title="Ajustes"
        subtitle="Pesos, limites, e-mail e importação. O que muda aqui muda a fila de segunda."
        actions={
          <span className="inline-flex items-center gap-1.5 border border-dashed border-ink-300 px-2.5 py-1 font-mono text-[8.5px] uppercase tracking-[0.12em] text-ink-500">
            <ShieldCheck size={11} aria-hidden="true" />
            dados fictícios
          </span>
        }
      />

      <div className="mt-5 grid items-start gap-4 xl:grid-cols-[340px_minmax(0,1fr)]">
        {/* Organização */}
        <div className="flex flex-col gap-4">
        <section className="card">
          <div className="border-b border-ink-100 px-4 py-3">
            <h2 className="font-display text-[17px] font-medium leading-tight text-ink-900">Organização</h2>
            <p className="mt-0.5 text-[10.5px] text-ink-500">Identidade e unidades da conta</p>
          </div>
          {loading ? (
            <div className="space-y-3 p-4">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-3 w-32" />
              <Skeleton className="h-16 w-full" />
            </div>
          ) : data ? (
            <div className="p-4">
              <h3 className="font-display text-[22px] font-medium tracking-[-0.02em] text-ink-900">
                {data.org.name}
              </h3>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-ink-500">
                <span>{data.org.segmentLabel}</span>
                <span className="text-ink-300" aria-hidden="true">
                  ·
                </span>
                <span className="inline-flex items-center gap-1">
                  <MapPin size={10} aria-hidden="true" />
                  {data.org.city}
                </span>
                <span className="ml-auto rounded border border-ink-200 bg-ink-50 px-1.5 py-[1px] text-[9px] font-semibold uppercase tracking-[0.04em] text-ink-500">
                  {data.org.plan}
                </span>
              </p>

              <div className="mt-4 flex items-center justify-between border-t border-ink-100 pt-3">
                <p className="text-[9.5px] font-semibold uppercase tracking-[0.08em] text-ink-500">
                  Unidades
                </p>
                <span className="text-[10px] text-ink-500 tabular-nums">
                  {formatNumber(data.units.length)}
                </span>
              </div>
              <ul className="mt-1 divide-y divide-ink-100">
                {data.units.map((unit) => (
                  <li key={unit.id} className="flex items-start gap-2.5 py-2.5">
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-ink-200 bg-ink-50 text-ink-500">
                      <Building2 size={11} aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[11.5px] font-medium text-ink-900">{unit.name}</p>
                      <p className="truncate text-[9.5px] text-ink-500">{unit.address}</p>
                    </div>
                    <span className="shrink-0 text-[10px] text-ink-500 tabular-nums">
                      {formatNumber(unit.students)}
                    </span>
                  </li>
                ))}
                {data.units.length === 0 ? (
                  <li className="py-3 text-[11px] text-ink-500">Nenhuma unidade cadastrada.</li>
                ) : null}
              </ul>

              <div className="mt-3 flex items-center gap-2 border-t border-ink-100 pt-3 text-[9.5px] text-ink-500">
                <Users size={11} aria-hidden="true" />
                {formatNumber(data.org.students)} alunos ·{" "}
                {data.lastSyncAt
                  ? `sincronizada ${relativeTime(data.lastSyncAt)}`
                  : "sem sincronização"}
              </div>
            </div>
          ) : null}
        </section>

        <section className="card">
          <div className="border-b border-ink-100 px-4 py-2.5">
            <h2 className="font-display text-[17px] font-medium leading-tight text-ink-900">Limites em uso</h2>
            <p className="mt-0.5 text-[10.5px] text-ink-500">Como o score vira fila</p>
          </div>
          <div className="space-y-2 p-3.5">
            <div className="flex items-center justify-between gap-3">
              <RiskBadge band="high" />
              <p className="text-[10.5px] text-ink-500">
                Score <strong className="font-semibold text-ink-900 tabular-nums">{formatNumber(thresholds.high)}+</strong>{" "}
                <span className="text-ink-600">entra na fila</span>
              </p>
            </div>
            <div className="flex items-center justify-between gap-3">
              <RiskBadge band="mid" />
              <p className="text-[10.5px] text-ink-500">
                Score <strong className="font-semibold text-ink-900 tabular-nums">{formatNumber(thresholds.mid)}+</strong>{" "}
                <span className="text-ink-600">vai para a base</span>
              </p>
            </div>
            <div className="flex items-center justify-between gap-3">
              <RiskBadge band="low" />
              <p className="text-[10.5px] text-ink-500">
                Score <strong className="font-semibold text-ink-900 tabular-nums">&lt; {formatNumber(thresholds.mid)}</strong>{" "}
                <span className="text-ink-600">monitorado</span>
              </p>
            </div>
          </div>
          <div className="border-t border-ink-100 px-4 py-2.5 text-[10px] leading-relaxed text-ink-500">
            Combo ×{formatNumber(combo, 2)} aplicado quando dois ou mais sinais coincidem.
          </div>
        </section>
        </div>

        {/* Calibração */}
        <section className="card overflow-hidden">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-ink-100 px-5 py-4">
            <div>
              <h2 className="font-display text-[17px] font-medium leading-tight text-ink-900">Pesos do score</h2>
              <p className="mt-0.5 text-[10.5px] text-ink-500">
                Seis sinais explicáveis. A soma precisa dar exatamente 100.
              </p>
            </div>
            <div
              className={cn(
                "flex items-center gap-2 rounded-lg border px-3 py-1.5",
                sumValid ? "border-ok-500/25 bg-ok-50" : "border-warn-500/30 bg-warn-50",
              )}
            >
              {sumValid ? (
                <CircleCheck size={15} className="text-ok-700" aria-hidden="true" />
              ) : (
                <TriangleAlert size={15} className="text-warn-700" aria-hidden="true" />
              )}
              <div className="text-right">
                <p className="text-[8.5px] font-semibold uppercase tracking-[0.08em] text-ink-500">
                  Soma
                </p>
                <p
                  className={cn(
                    "font-display text-[19px] font-medium leading-none tabular-nums",
                    sumValid ? "text-ok-700" : "text-warn-700",
                  )}
                >
                  {formatNumber(sum)}
                  <span className="font-sans text-[10px] font-normal text-ink-500"> /100</span>
                </p>
              </div>
            </div>
          </div>

          {loading || !weights ? (
            <div className="grid gap-5 p-5 md:grid-cols-2">
              {Array.from({ length: 6 }).map((_, index) => (
                <div key={index} className="space-y-2">
                  <div className="skeleton h-3 w-36" />
                  <div className="skeleton h-2 w-full" />
                  <div className="skeleton h-8 w-20" />
                </div>
              ))}
            </div>
          ) : (
            <>
              <div className="grid gap-x-6 gap-y-4 p-5 md:grid-cols-2">
                {WEIGHT_FIELDS.map((field) => (
                  <div key={field.key}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <label
                          htmlFor={`weight-${field.key}`}
                          className="text-[11.5px] font-medium text-ink-900"
                        >
                          {field.label}
                        </label>
                        <p className="mt-0.5 text-[10px] leading-snug text-ink-500">{field.hint}</p>
                      </div>
                      <div className="relative shrink-0">
                        <input
                          id={`weight-${field.key}`}
                          type="number"
                          min={0}
                          max={100}
                          step={1}
                          value={weights[field.key]}
                          onChange={(event) => {
                            const parsed = Number(event.target.value);
                            const value = Number.isFinite(parsed)
                              ? Math.max(0, Math.min(100, Math.round(parsed)))
                              : 0;
                            setWeights((current) =>
                              current ? { ...current, [field.key]: value } : current,
                            );
                          }}
                          className="field h-8 w-[76px] pr-7 text-right text-[11.5px] tabular-nums"
                        />
                        <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[9px] text-ink-500">
                          pts
                        </span>
                      </div>
                    </div>
                    <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-ink-100">
                      <div
                        className="h-full rounded-full bg-brand-500"
                        style={{ width: `${weights[field.key]}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="border-t border-ink-100 px-5 py-4">
                <p className="text-[9.5px] font-semibold uppercase tracking-[0.08em] text-ink-500">
                  Ajuste fino
                </p>
                <div className="mt-3 grid gap-4 sm:grid-cols-3">
                  <div>
                    <label htmlFor="combo-multiplier" className="text-[11.5px] font-medium text-ink-900">
                      Multiplicador combo
                    </label>
                    <p className="mt-0.5 text-[10px] leading-snug text-ink-500">
                      Quando 2+ sinais aparecem juntos. Entre 1,00 e 1,50.
                    </p>
                    <input
                      id="combo-multiplier"
                      type="number"
                      min={1}
                      max={1.5}
                      step={0.05}
                      value={combo}
                      onChange={(event) => setCombo(Number(event.target.value))}
                      className="field mt-1.5 h-8 w-24 text-[11.5px] tabular-nums"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="threshold-high"
                      className="text-[11.5px] font-medium text-ink-900"
                    >
                      Limite de risco alto
                    </label>
                    <p className="mt-0.5 text-[10px] leading-snug text-ink-500">
                      Score mínimo para entrar na fila.
                    </p>
                    <input
                      id="threshold-high"
                      type="number"
                      min={0}
                      max={100}
                      step={1}
                      value={thresholds.high}
                      onChange={(event) =>
                        setThresholds((current) => ({ ...current, high: Number(event.target.value) }))
                      }
                      className="field mt-1.5 h-8 w-24 text-[11.5px] tabular-nums"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="threshold-mid"
                      className="text-[11.5px] font-medium text-ink-900"
                    >
                      Limite de risco médio
                    </label>
                    <p className="mt-0.5 text-[10px] leading-snug text-ink-500">
                      Precisa ser menor que o limite alto.
                    </p>
                    <input
                      id="threshold-mid"
                      type="number"
                      min={0}
                      max={100}
                      step={1}
                      value={thresholds.mid}
                      onChange={(event) =>
                        setThresholds((current) => ({ ...current, mid: Number(event.target.value) }))
                      }
                      className="field mt-1.5 h-8 w-24 text-[11.5px] tabular-nums"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink-100 bg-ink-50/60 px-5 py-3.5">
                <div className="space-y-1">
                  <p className="text-[10px] text-ink-500">
                    Salvar reprocessa o score de todos os alunos ativos.
                  </p>
                  {!sumValid ? (
                    <p className="flex items-center gap-1.5 text-[10.5px] font-medium text-warn-700">
                      <TriangleAlert size={11} aria-hidden="true" />
                      A soma está em {formatNumber(sum)} de 100.{" "}
                      {sum < 100
                        ? `${100 - sum === 1 ? "Falta" : "Faltam"} ${formatNumber(100 - sum)} ${
                            100 - sum === 1 ? "ponto" : "pontos"
                          }.`
                        : `Passou em ${formatNumber(sum - 100)} ${
                            sum - 100 === 1 ? "ponto" : "pontos"
                          }.`}
                    </p>
                  ) : null}
                  {!thresholdsValid ? (
                    <p className="flex items-center gap-1.5 text-[10.5px] font-medium text-warn-700">
                      <TriangleAlert size={11} aria-hidden="true" />
                      O limite alto precisa ser maior que o médio.
                    </p>
                  ) : null}
                  {!comboValid ? (
                    <p className="flex items-center gap-1.5 text-[10.5px] font-medium text-warn-700">
                      <TriangleAlert size={11} aria-hidden="true" />
                      O multiplicador precisa ficar entre 1,00 e 1,50.
                    </p>
                  ) : null}
                  {saveError ? (
                    <p className="flex items-center gap-1.5 text-[10.5px] text-danger-700">
                      <TriangleAlert size={11} aria-hidden="true" />
                      {saveError}
                    </p>
                  ) : null}
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={!canSave || saving}
                  onClick={() => void save()}
                >
                  {saving ? <LoaderCircle size={13} className="animate-spin" aria-hidden="true" /> : null}
                  {saving ? "Recalculando…" : "Salvar e recalcular"}
                </button>
              </div>
            </>
          )}
        </section>
      </div>

      <EmailSettingsSection />

      {/* Importação */}
      <section className="card mt-4 overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-ink-100 px-5 py-4">
          <div>
            <h2 className="font-display text-[17px] font-medium leading-tight text-ink-900">Importar CSV</h2>
            <p className="mt-0.5 text-[10.5px] text-ink-500">
              Alunos, frequência de 90 dias e pagamentos. Cabeçalho obrigatório.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded border border-ink-200 bg-ink-50 px-1.5 py-1 text-[9.5px] font-medium text-ink-500">
            <Info size={10} aria-hidden="true" />
            separador , ou ;
          </span>
        </div>

        <div className="p-5">
          <label
            htmlFor="csv-file"
            onDragOver={(event) => {
              event.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragOver(false);
              const file = event.dataTransfer.files?.[0];
              if (file) handleFile(file);
            }}
            className={cn(
              "flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-6 py-8 text-center transition-colors focus-within:ring-2 focus-within:ring-brand-300",
              dragOver
                ? "border-brand-500 bg-brand-50/70"
                : "border-ink-300 bg-ink-50/40 hover:border-brand-400 hover:bg-brand-50/30",
            )}
          >
            <input
              id="csv-file"
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) handleFile(file);
                event.target.value = "";
              }}
            />
            <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-ink-200 bg-white text-ink-500 shadow-card">
              {previewing ? (
                <LoaderCircle size={18} className="animate-spin" aria-hidden="true" />
              ) : (
                <CloudUpload size={18} aria-hidden="true" />
              )}
            </span>
            <p className="mt-3 text-[12.5px] font-medium text-ink-900">
              {previewing
                ? "Lendo e conferindo o arquivo…"
                : "Arraste o CSV ou clique para escolher"}
            </p>
            <p className="mt-1 max-w-[420px] text-[10.5px] leading-relaxed text-ink-500">
              O arquivo é lido no navegador e enviado como texto. Nada é instalado e nenhuma senha
              do seu sistema é pedida.
            </p>
            {fileName ? (
              <p className="mt-2 inline-flex items-center gap-1.5 rounded border border-ink-200 bg-white px-2 py-1 text-[10px] text-ink-600">
                <FileSpreadsheet size={11} aria-hidden="true" />
                {fileName}
              </p>
            ) : null}
          </label>

          {importError ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-danger-500/25 bg-danger-50 px-3 py-2.5">
              <p className="flex items-start gap-2 text-[11px] text-danger-700">
                <TriangleAlert size={13} className="mt-px shrink-0" aria-hidden="true" />
                {importError}
              </p>
              {csv && fileName && !previewing ? (
                <button
                  type="button"
                  className="text-[10.5px] font-semibold text-danger-700 underline underline-offset-4"
                  onClick={() => void runPreview(fileName, csv)}
                >
                  Tentar de novo
                </button>
              ) : null}
            </div>
          ) : null}

          {preview ? (
            <div className="mt-4 overflow-hidden rounded-xl border border-ink-200">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-100 bg-ink-50/60 px-4 py-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-ink-200 bg-white text-ink-500">
                    <FileSpreadsheet size={15} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[11.5px] font-medium text-ink-900">
                      {preview.fileName}
                    </p>
                    <p className="text-[9.5px] text-ink-500 tabular-nums">
                      {formatNumber(preview.totalRows)} linhas ·{" "}
                      {formatNumber(preview.detectedColumns.length)} colunas detectadas
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full border px-2 py-[2px] text-[9.5px] font-semibold",
                      preview.canCommit
                        ? "border-ok-500/25 bg-ok-50 text-ok-700"
                        : "border-warn-500/25 bg-warn-50 text-warn-700",
                    )}
                  >
                    {preview.canCommit ? (
                      <CircleCheck size={10} aria-hidden="true" />
                    ) : (
                      <TriangleAlert size={10} aria-hidden="true" />
                    )}
                    {preview.canCommit ? "Pronto para importar" : "Revisar avisos"}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setPreview(null);
                      setCsv(null);
                      setFileName(null);
                      setImportError(null);
                    }}
                    className="rounded p-1 text-ink-500 hover:bg-ink-100 hover:text-ink-700"
                    aria-label="Descartar prévia da importação"
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="grid gap-5 p-4 lg:grid-cols-[250px_minmax(0,1fr)]">
                <div>
                  <p className="label">Mapeamento detectado</p>
                  <ul className="space-y-1.5">
                    {MAPPING_FIELDS.map((field) => {
                      const column = preview.mapping[field.key];
                      return (
                        <li key={field.key} className="flex items-center justify-between gap-2">
                          <span className="text-[10.5px] text-ink-500">{field.label}</span>
                          <span
                            className={cn(
                              "truncate text-[10.5px]",
                              column ? "font-medium text-ink-800" : "text-ink-500",
                            )}
                          >
                            {column ?? "não detectado"}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>

                <div className="min-w-0">
                  <p className="label">Prévia · 5 primeiras linhas</p>
                  {preview.sample.length > 0 ? (
                    <div className="overflow-x-auto rounded-lg border border-ink-100">
                      <table className="min-w-full text-[10px]">
                        <thead>
                          <tr className="bg-ink-50">
                            {Object.keys(preview.sample[0]).map((column) => (
                              <th
                                key={column}
                                className="whitespace-nowrap border-b border-ink-100 px-2 py-1.5 text-left font-semibold text-ink-500"
                              >
                                {column}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {preview.sample.slice(0, 5).map((row, index) => (
                            <tr key={index} className="border-b border-ink-100 last:border-0">
                              {Object.keys(preview.sample[0]).map((column) => (
                                <td
                                  key={column}
                                  className="max-w-[160px] truncate whitespace-nowrap px-2 py-1.5 text-ink-600"
                                  title={row[column]}
                                >
                                  {row[column] || "—"}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="rounded-lg border border-dashed border-ink-200 px-3 py-4 text-[10.5px] text-ink-500">
                      O arquivo não trouxe linhas de exemplo.
                    </p>
                  )}
                </div>
              </div>

              {preview.warnings.length > 0 ? (
                <div className="mx-4 mb-4 rounded-lg border border-warn-500/25 bg-warn-50 px-3.5 py-3">
                  <p className="flex items-center gap-1.5 text-[10.5px] font-semibold text-warn-700">
                    <TriangleAlert size={12} aria-hidden="true" />
                    {preview.warnings.length}{" "}
                    {preview.warnings.length === 1 ? "aviso" : "avisos"} antes de importar
                  </p>
                  <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[10px] leading-relaxed text-warn-700">
                    {preview.warnings.map((warning, index) => (
                      <li key={index}>{warning}</li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink-100 bg-ink-50/50 px-4 py-3">
                <p className="text-[10px] text-ink-500">
                  {preview.canCommit
                    ? "Linhas sem nome ou e-mail são ignoradas com aviso."
                    : "Resolva os avisos para liberar a importação."}
                </p>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={!preview.canCommit || committing}
                  onClick={() => void commit()}
                >
                  {committing ? (
                    <LoaderCircle size={13} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <CloudUpload size={13} aria-hidden="true" />
                  )}
                  {committing ? "Importando…" : `Importar ${formatNumber(preview.totalRows)} linhas`}
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </section>

      {/* Histórico */}
      <section className="card mt-4 overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-ink-100 px-5 py-3.5">
          <div>
            <h2 className="font-display text-[17px] font-medium leading-tight text-ink-900">Histórico de importações</h2>
            <p className="mt-0.5 text-[10.5px] text-ink-500">Cada arquivo aplicado à base</p>
          </div>
          <span className="text-[10px] text-ink-500 tabular-nums">
            {formatNumber(history.length)} {history.length === 1 ? "registro" : "registros"}
          </span>
        </div>

        {loading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 3 }).map((_, index) => (
              <Skeleton key={index} className="h-8 w-full" />
            ))}
          </div>
        ) : history.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="table-farol min-w-[700px]">
              <thead>
                <tr>
                  <th className="!pl-5">Arquivo</th>
                  <th>Quando</th>
                  <th className="text-right">Linhas</th>
                  <th className="text-right">Inseridos</th>
                  <th className="text-right">Atualizados</th>
                  <th className="!pr-5 text-right">Ignorados</th>
                </tr>
              </thead>
              <tbody>
                {history.map((entry) => (
                  <tr key={entry.id}>
                    <td className="!pl-5">
                      <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-ink-900">
                        <FileSpreadsheet size={12} className="text-ink-500" aria-hidden="true" />
                        {entry.fileName}
                      </span>
                    </td>
                    <td>
                      <p className="text-[11px] text-ink-700">{relativeTime(entry.createdAt)}</p>
                      <p className="text-[9.5px] text-ink-500">
                        {formatDateShort(entry.createdAt)}
                      </p>
                    </td>
                    <td className="text-right text-[11px] text-ink-700 tabular-nums">
                      {formatNumber(entry.rows)}
                    </td>
                    <td className="text-right text-[11px] text-ok-700 tabular-nums">
                      {formatNumber(entry.inserted)}
                    </td>
                    <td className="text-right text-[11px] text-ink-700 tabular-nums">
                      {formatNumber(entry.updated)}
                    </td>
                    <td className="!pr-5 text-right text-[11px] text-ink-500 tabular-nums">
                      {formatNumber(entry.skipped)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            compact
            icon={<FileSpreadsheet size={16} aria-hidden="true" />}
            title="Nenhuma importação ainda"
            description="O primeiro CSV aplicado aparece aqui, com contagem de linhas inseridas e ignoradas."
          />
        )}
      </section>

      <BillingSection />
    </div>
  );
}
