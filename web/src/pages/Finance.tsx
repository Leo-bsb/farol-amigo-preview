import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type {
  ReceivableItem,
  SupplierContractItem,
  UpsertSupplierContractRequest,
} from "@shared/contracts";
import {
  Ban,
  Banknote,
  CalendarClock,
  ChevronDown,
  CircleAlert,
  CreditCard,
  FileText,
  LoaderCircle,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  TriangleAlert,
  Wallet,
  X,
} from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { SegmentedControl } from "@/components/SegmentedControl";
import { Skeleton } from "@/components/Skeleton";
import { StatCard } from "@/components/StatCard";
import { StudentDrawer } from "@/components/StudentDrawer";
import {
  createContract,
  createRenegotiation,
  errorMessage,
  getFinanceOverview,
  getSettings,
  updateContract,
} from "@/lib/api";
import { cn } from "@/lib/cn";
import { useAsync, usePageTitle, useToast } from "@/lib/hooks";
import {
  formatBRL,
  formatDateShort,
  formatNumber,
  plural,
  relativeDay,
  relativeTime,
} from "@/lib/format";

type FinanceTab = "receivables" | "contracts";
type Tone = "neutral" | "positive" | "warning" | "danger" | "brand";

const TONE: Record<Tone, string> = {
  neutral: "border-ink-200 bg-ink-50 text-ink-600",
  positive: "border-ok-500/25 bg-ok-50 text-ok-700",
  warning: "border-warn-500/25 bg-warn-50 text-warn-700",
  danger: "border-danger-500/25 bg-danger-50 text-danger-700",
  brand: "border-brand-200 bg-brand-50 text-brand-700",
};

const CARD_META: Record<ReceivableItem["cardStatus"], { label: string; tone: Tone }> = {
  active: { label: "Cartão ativo", tone: "positive" },
  failed: { label: "Cartão recusado", tone: "danger" },
  expiring: { label: "Cartão vencendo", tone: "warning" },
  unknown: { label: "Sem cartão", tone: "neutral" },
};

const CONTRACT_STATUS: Record<SupplierContractItem["status"], { label: string; tone: Tone }> = {
  active: { label: "Ativo", tone: "positive" },
  expiring: { label: "Vencendo", tone: "warning" },
  cancelled: { label: "Cancelado", tone: "neutral" },
  expired: { label: "Vencido", tone: "danger" },
};

const CATEGORY_SUGGESTIONS = [
  "Manutenção",
  "Software",
  "Aluguel",
  "Limpeza",
  "Energia",
  "Marketing",
  "Segurança",
  "Equipamentos",
];

function Pill({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-[3px] border px-1.5 py-[3px] font-mono text-[9px] uppercase tracking-[0.08em]",
        TONE[tone],
      )}
    >
      {children}
    </span>
  );
}

function isoDay(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function todayISO(): string {
  return isoDay(new Date());
}

function toDateInput(value: string | null | undefined): string {
  if (!value) return "";
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim());
  return match ? match[1] : "";
}

function centsToInput(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return "";
  return (cents / 100).toFixed(2).replace(".", ",");
}

/** Aceita "1.200", "1.200,50" e "1200.50" e devolve centavos. */
function parseMoneyToCents(value: string): number | null {
  const cleaned = value.replace(/[^\d.,]/g, "").trim();
  if (!cleaned) return null;
  const normalized = cleaned.includes(",")
    ? cleaned.replace(/\./g, "").replace(",", ".")
    : /^\d{1,3}(\.\d{3})+$/.test(cleaned)
      ? cleaned.replace(/\./g, "")
      : cleaned;
  const amount = Number(normalized);
  if (!Number.isFinite(amount)) return null;
  return Math.round(amount * 100);
}

export function Finance() {
  usePageTitle("Financeiro");
  const toast = useToast();
  const { data, error, loading, reload } = useAsync(() => getFinanceOverview(), []);
  const settings = useAsync(() => getSettings(), []);

  const [tab, setTab] = useState<FinanceTab>("receivables");
  const [openStudentId, setOpenStudentId] = useState<string | null>(null);
  const [renegotiation, setRenegotiation] = useState<ReceivableItem | null>(null);
  const [contractDraft, setContractDraft] = useState<SupplierContractItem | null | undefined>(
    undefined,
  );
  const [cancelTarget, setCancelTarget] = useState<SupplierContractItem | null>(null);

  const summary = data?.summary;
  const receivables = data?.receivables ?? [];
  const contracts = data?.contracts ?? [];
  const units = settings.data?.units ?? [];

  const unitsForModal = useMemo(() => {
    const map = new Map(units.map((unit) => [unit.id, unit.name] as const));
    if (contractDraft?.unitId) {
      map.set(contractDraft.unitId, contractDraft.unitName ?? contractDraft.unitId);
    }
    return [...map.entries()];
  }, [units, contractDraft]);

  function handleRefresh() {
    reload();
    toast.push("Buscando a posição atual de caixa e contratos.", "info");
  }

  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="Operação · financeiro"
        title="Financeiro"
        subtitle="Antecipe o caixa: atraso, cartão recusado e contratos que renovam sem você ver. Leitura e cadastro — nenhuma cobrança é executada."
        actions={
          <button
            type="button"
            onClick={handleRefresh}
            disabled={loading}
            className="btn btn-outline btn-sm"
            aria-label="Atualizar financeiro"
          >
            <RefreshCw
              size={13}
              className={loading ? "animate-spin" : undefined}
              aria-hidden="true"
            />
            Atualizar
          </button>
        }
      />

      {summary ? (
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Em atraso"
            value={formatBRL(summary.overdueCents)}
            hint={`${formatNumber(summary.overdueStudents)} ${plural(
              summary.overdueStudents,
              "aluno",
              "alunos",
            )} com parcela vencida`}
            icon={<TriangleAlert size={15} className="text-danger-500" aria-hidden="true" />}
          />
          <StatCard
            label="Cartão recusado"
            value={formatNumber(summary.cardFailed)}
            hint="Falhas que travam a próxima fatura"
            icon={<CreditCard size={15} className="text-warn-500" aria-hidden="true" />}
          />
          <StatCard
            label="A vencer"
            value={formatBRL(summary.dueSoonCents)}
            hint="Parcelas que vencem nos próximos dias"
            icon={<CalendarClock size={15} className="text-beam-600" aria-hidden="true" />}
          />
          <StatCard
            label="Contratos / mês"
            value={formatBRL(summary.contractsMonthlyCents)}
            hint={`${formatNumber(summary.contractsRenewing)} renovam · ${formatNumber(
              summary.contractsAdjusting,
            )} com reajuste próximo`}
            icon={<FileText size={15} className="text-brand-600" aria-hidden="true" />}
          />
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap items-start gap-2 border border-dashed border-ink-300 bg-[#FFFDF8] px-3.5 py-2.5">
        <ShieldCheck size={13} className="mt-px shrink-0 text-brand-600" aria-hidden="true" />
        <p className="max-w-[820px] text-[10.5px] leading-relaxed text-ink-600">
          O Farol sinaliza e registra. Não simula cobrança, não gera boleto e não movimenta
          pagamentos. Acordos e contratos ficam apenas para acompanhamento da operação.
        </p>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          ariaLabel="Seção do financeiro"
          value={tab}
          onChange={(value) => setTab(value as FinanceTab)}
          size="md"
          options={[
            {
              value: "receivables",
              label: "A receber",
              count: data ? receivables.length : undefined,
            },
            {
              value: "contracts",
              label: "Contratos",
              count: data ? contracts.length : undefined,
            },
          ]}
        />
        {tab === "contracts" ? (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setContractDraft(null)}
          >
            <Plus size={13} aria-hidden="true" />
            Novo contrato
          </button>
        ) : (
          <span className="inline-flex items-center gap-1.5 font-mono text-[8.5px] uppercase tracking-[0.08em] text-ink-500">
            <Wallet size={10} aria-hidden="true" />
            {formatNumber(receivables.length)} em acompanhamento
          </span>
        )}
      </div>

      {error && data ? (
        <p
          role="status"
          className="mt-3 border border-danger-500/25 bg-danger-50 px-3 py-2 text-[11.5px] leading-relaxed text-danger-700"
        >
          Não foi possível atualizar o financeiro: {error}
        </p>
      ) : null}

      {error && !data ? (
        <div className="mt-6">
          <EmptyState
            icon={<TriangleAlert size={18} aria-hidden="true" />}
            title="Não foi possível carregar o financeiro"
            description={error}
            action={
              <button type="button" className="btn btn-primary btn-sm" onClick={reload}>
                Tentar de novo
              </button>
            }
          />
        </div>
      ) : loading && !data ? (
        <div className="mt-4 space-y-3" aria-busy="true" aria-label="Carregando financeiro">
          <Skeleton className="h-14 w-full" />
          <div className="hidden md:block">
            {Array.from({ length: 6 }).map((_, index) => (
              <Skeleton key={index} className="mb-2 h-12 w-full" />
            ))}
          </div>
          <div className="space-y-2 md:hidden">
            {Array.from({ length: 4 }).map((_, index) => (
              <Skeleton key={index} className="h-40 w-full" />
            ))}
          </div>
        </div>
      ) : data ? (
        <>
          {tab === "receivables" ? (
            <>
              <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="font-display text-[20px] font-medium text-ink-900">A receber</h2>
                  <p className="mt-1 max-w-[680px] text-[11.5px] leading-relaxed text-ink-500">
                    Parcelas em aberto e atrasadas. Abra a ficha para falar com o aluno ou
                    registre um acordo para acompanhar as parcelas.
                  </p>
                </div>
                {loading ? (
                  <span className="inline-flex items-center gap-1.5 font-mono text-[8.5px] uppercase tracking-[0.1em] text-ink-500">
                    <RefreshCw size={10} className="animate-spin" aria-hidden="true" />
                    Atualizando
                  </span>
                ) : null}
              </div>

              {receivables.length === 0 ? (
                <div className="card mt-3">
                  <EmptyState
                    icon={<Banknote size={18} aria-hidden="true" />}
                    title="Nenhuma parcela em aberto"
                    description="Nada em atraso ou a vencer no recorte atual. A próxima leitura aparece aqui."
                  />
                </div>
              ) : (
                <>
                  <div className="card mt-3 hidden overflow-hidden md:block">
                    <div className={cn("overflow-x-auto", loading && "opacity-60")}>
                      <table className="table-farol min-w-[960px]">
                        <thead>
                          <tr>
                            <th className="!pl-4">Aluno</th>
                            <th className="text-right">Valor</th>
                            <th>Vencimento</th>
                            <th>Atraso</th>
                            <th>Cartão</th>
                            <th>Última tentativa</th>
                            <th className="!pr-4 text-right">Ações</th>
                          </tr>
                        </thead>
                        <tbody>
                          {receivables.map((item) => {
                            const card = CARD_META[item.cardStatus];
                            const late = item.status === "late";
                            return (
                              <tr key={`${item.studentId}-${item.dueDate}-${item.amountCents}`}>
                                <td className="!pl-4">
                                  <button
                                    type="button"
                                    onClick={() => setOpenStudentId(item.studentId)}
                                    className="max-w-[240px] text-left"
                                    aria-label={`Abrir ficha de ${item.studentName}`}
                                  >
                                    <p className="truncate text-[12.5px] font-medium text-ink-900 hover:text-brand-700">
                                      {item.studentName}
                                    </p>
                                    <p className="truncate font-mono text-[9px] uppercase tracking-[0.05em] text-ink-500">
                                      {item.unitName}
                                    </p>
                                  </button>
                                </td>
                                <td className="text-right">
                                  <span
                                    className={cn(
                                      "font-display text-[13px] font-medium tabular-nums",
                                      late ? "text-danger-700" : "text-ink-900",
                                    )}
                                  >
                                    {formatBRL(item.amountCents)}
                                  </span>
                                </td>
                                <td>
                                  <p className="text-[11.5px] text-ink-700">
                                    {formatDateShort(item.dueDate)}
                                  </p>
                                  <p className="text-[10px] text-ink-500">
                                    {relativeDay(item.dueDate)}
                                  </p>
                                </td>
                                <td>
                                  {late ? (
                                    <span className="text-[11.5px] font-semibold text-danger-700 tabular-nums">
                                      {formatNumber(item.daysOverdue)}{" "}
                                      {plural(item.daysOverdue, "dia", "dias")}
                                    </span>
                                  ) : (
                                    <span className="text-[11.5px] text-ink-500">A vencer</span>
                                  )}
                                </td>
                                <td>
                                  <Pill tone={card.tone}>{card.label}</Pill>
                                </td>
                                <td>
                                  {item.attempts === 0 ? (
                                    <span className="text-[11px] text-ink-500">Sem tentativa</span>
                                  ) : (
                                    <>
                                      <p className="text-[11px] text-ink-700">
                                        {formatNumber(item.attempts)}{" "}
                                        {plural(item.attempts, "tentativa", "tentativas")}
                                      </p>
                                      <p className="text-[10px] text-ink-500">
                                        {relativeTime(item.lastAttemptAt)}
                                      </p>
                                    </>
                                  )}
                                </td>
                                <td className="!pr-4">
                                  <div className="flex items-center justify-end gap-1">
                                    <button
                                      type="button"
                                      className="btn btn-ghost btn-xs"
                                      onClick={() => setOpenStudentId(item.studentId)}
                                    >
                                      Ficha
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-outline btn-xs"
                                      onClick={() => setRenegotiation(item)}
                                    >
                                      Acordo
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <ul
                    className={cn(
                      "card mt-3 divide-y divide-ink-100 overflow-hidden md:hidden",
                      loading && "opacity-60",
                    )}
                  >
                    {receivables.map((item) => {
                      const card = CARD_META[item.cardStatus];
                      const late = item.status === "late";
                      return (
                        <li
                          key={`${item.studentId}-${item.dueDate}-${item.amountCents}`}
                          className="p-4"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <button
                              type="button"
                              onClick={() => setOpenStudentId(item.studentId)}
                              className="min-w-0 text-left"
                              aria-label={`Abrir ficha de ${item.studentName}`}
                            >
                              <p className="truncate text-[13px] font-semibold text-ink-900">
                                {item.studentName}
                              </p>
                              <p className="mt-0.5 truncate font-mono text-[9px] uppercase tracking-[0.05em] text-ink-500">
                                {item.unitName}
                              </p>
                            </button>
                            <span
                              className={cn(
                                "shrink-0 font-display text-[16px] font-medium tabular-nums",
                                late ? "text-danger-700" : "text-ink-900",
                              )}
                            >
                              {formatBRL(item.amountCents)}
                            </span>
                          </div>

                          <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-3">
                            <div>
                              <p className="font-mono text-[8.5px] uppercase tracking-[0.1em] text-ink-500">
                                Vencimento
                              </p>
                              <p className="mt-1 text-[11.5px] text-ink-700">
                                {formatDateShort(item.dueDate)}
                              </p>
                              <p className="text-[10px] text-ink-500">{relativeDay(item.dueDate)}</p>
                            </div>
                            <div>
                              <p className="font-mono text-[8.5px] uppercase tracking-[0.1em] text-ink-500">
                                Atraso
                              </p>
                              <p
                                className={cn(
                                  "mt-1 text-[11.5px] tabular-nums",
                                  late ? "font-semibold text-danger-700" : "text-ink-500",
                                )}
                              >
                                {late
                                  ? `${formatNumber(item.daysOverdue)} ${plural(
                                      item.daysOverdue,
                                      "dia",
                                      "dias",
                                    )}`
                                  : "A vencer"}
                              </p>
                            </div>
                            <div>
                              <p className="font-mono text-[8.5px] uppercase tracking-[0.1em] text-ink-500">
                                Cartão
                              </p>
                              <div className="mt-1">
                                <Pill tone={card.tone}>{card.label}</Pill>
                              </div>
                            </div>
                            <div>
                              <p className="font-mono text-[8.5px] uppercase tracking-[0.1em] text-ink-500">
                                Última tentativa
                              </p>
                              <p className="mt-1 text-[11px] text-ink-700">
                                {item.attempts === 0
                                  ? "Sem tentativa"
                                  : `${formatNumber(item.attempts)}x · ${relativeTime(
                                      item.lastAttemptAt,
                                    )}`}
                              </p>
                            </div>
                          </div>

                          <div className="mt-3 flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              className="btn btn-outline btn-xs"
                              onClick={() => setOpenStudentId(item.studentId)}
                            >
                              Abrir ficha
                            </button>
                            <button
                              type="button"
                              className="btn btn-primary btn-xs"
                              onClick={() => setRenegotiation(item)}
                            >
                              Registrar acordo
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            </>
          ) : (
            <>
              <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="font-display text-[20px] font-medium text-ink-900">Contratos</h2>
                  <p className="mt-1 max-w-[680px] text-[11.5px] leading-relaxed text-ink-500">
                    Renovação automática, aviso prévio e reajuste. Cadastre para não perder o
                    prazo de cancelamento ou renegociação.
                  </p>
                </div>
                <span className="font-mono text-[8.5px] uppercase tracking-[0.08em] text-ink-500 tabular-nums">
                  {formatBRL(summary?.contractsMonthlyCents ?? 0)} / mês
                </span>
              </div>

              {contracts.length === 0 ? (
                <div className="card mt-3">
                  <EmptyState
                    icon={<FileText size={18} aria-hidden="true" />}
                    title="Nenhum contrato cadastrado"
                    description="Comece pelos contratos com renovação automática ou fim próximo. O cadastro é manual e não executa pagamento."
                    action={
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => setContractDraft(null)}
                      >
                        <Plus size={13} aria-hidden="true" />
                        Novo contrato
                      </button>
                    }
                  />
                </div>
              ) : (
                <>
                  <div className="card mt-3 hidden overflow-hidden md:block">
                    <div className={cn("overflow-x-auto", loading && "opacity-60")}>
                      <table className="table-farol min-w-[1020px]">
                        <thead>
                          <tr>
                            <th className="!pl-4">Fornecedor</th>
                            <th>Categoria</th>
                            <th className="text-right">Valor / mês</th>
                            <th>Fim</th>
                            <th>Renovação</th>
                            <th>Próximo reajuste</th>
                            <th>Status</th>
                            <th className="!pr-4 text-right">Ações</th>
                          </tr>
                        </thead>
                        <tbody>
                          {contracts.map((contract) => {
                            const status = CONTRACT_STATUS[contract.status];
                            const closed =
                              contract.status === "cancelled" || contract.status === "expired";
                            return (
                              <tr key={contract.id}>
                                <td className="!pl-4">
                                  <p className="max-w-[220px] truncate text-[12.5px] font-medium text-ink-900">
                                    {contract.supplier}
                                  </p>
                                  <p className="truncate font-mono text-[9px] uppercase tracking-[0.05em] text-ink-500">
                                    {contract.unitName ?? "Todas as unidades"}
                                  </p>
                                </td>
                                <td className="text-[11.5px] text-ink-700">{contract.category}</td>
                                <td className="text-right text-[11.5px] text-ink-800 tabular-nums">
                                  {formatBRL(contract.monthlyValueCents)}
                                </td>
                                <td>
                                  <p className="text-[11.5px] text-ink-700">
                                    {formatDateShort(contract.endsAt)}
                                  </p>
                                  <p className="text-[10px] text-ink-500">
                                    {contract.noticeDays} dias de aviso
                                  </p>
                                </td>
                                <td className="text-[11.5px] text-ink-700">
                                  {contract.autoRenew ? "Automática" : "Manual"}
                                </td>
                                <td>
                                  <p className="text-[11.5px] text-ink-700">
                                    {formatDateShort(contract.nextAdjustmentAt)}
                                  </p>
                                  <p className="text-[10px] text-ink-500">
                                    {contract.adjustmentIndex ?? "índice não definido"}
                                  </p>
                                </td>
                                <td>
                                  <Pill tone={status.tone}>{status.label}</Pill>
                                </td>
                                <td className="!pr-4">
                                  <div className="flex items-center justify-end gap-1">
                                    <button
                                      type="button"
                                      className="btn btn-outline btn-xs"
                                      onClick={() => setContractDraft(contract)}
                                    >
                                      <Pencil size={10} aria-hidden="true" />
                                      Editar
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-ghost btn-xs text-danger-700"
                                      onClick={() => setCancelTarget(contract)}
                                      disabled={closed}
                                      aria-label={`Cancelar contrato de ${contract.supplier}`}
                                    >
                                      <Ban size={10} aria-hidden="true" />
                                      Cancelar
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <ul
                    className={cn(
                      "card mt-3 divide-y divide-ink-100 overflow-hidden md:hidden",
                      loading && "opacity-60",
                    )}
                  >
                    {contracts.map((contract) => {
                      const status = CONTRACT_STATUS[contract.status];
                      const closed =
                        contract.status === "cancelled" || contract.status === "expired";
                      return (
                        <li key={contract.id} className="p-4">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="truncate text-[13px] font-semibold text-ink-900">
                                {contract.supplier}
                              </p>
                              <p className="mt-0.5 truncate font-mono text-[9px] uppercase tracking-[0.05em] text-ink-500">
                                {contract.category} ·{" "}
                                {contract.unitName ?? "todas as unidades"}
                              </p>
                            </div>
                            <div className="shrink-0 text-right">
                              <p className="font-display text-[16px] font-medium text-ink-900 tabular-nums">
                                {formatBRL(contract.monthlyValueCents)}
                              </p>
                              <p className="font-mono text-[8.5px] uppercase tracking-[0.08em] text-ink-500">
                                por mês
                              </p>
                            </div>
                          </div>

                          <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-3">
                            <div>
                              <p className="font-mono text-[8.5px] uppercase tracking-[0.1em] text-ink-500">
                                Fim
                              </p>
                              <p className="mt-1 text-[11.5px] text-ink-700">
                                {formatDateShort(contract.endsAt)}
                              </p>
                              <p className="text-[10px] text-ink-500">
                                aviso de {contract.noticeDays} dias
                              </p>
                            </div>
                            <div>
                              <p className="font-mono text-[8.5px] uppercase tracking-[0.1em] text-ink-500">
                                Renovação
                              </p>
                              <p className="mt-1 text-[11.5px] text-ink-700">
                                {contract.autoRenew ? "Automática" : "Manual"}
                              </p>
                            </div>
                            <div>
                              <p className="font-mono text-[8.5px] uppercase tracking-[0.1em] text-ink-500">
                                Próximo reajuste
                              </p>
                              <p className="mt-1 text-[11.5px] text-ink-700">
                                {formatDateShort(contract.nextAdjustmentAt)}
                              </p>
                              <p className="text-[10px] text-ink-500">
                                {contract.adjustmentIndex ?? "sem índice"}
                              </p>
                            </div>
                            <div>
                              <p className="font-mono text-[8.5px] uppercase tracking-[0.1em] text-ink-500">
                                Status
                              </p>
                              <div className="mt-1">
                                <Pill tone={status.tone}>{status.label}</Pill>
                              </div>
                            </div>
                          </div>

                          <div className="mt-3 flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              className="btn btn-outline btn-xs"
                              onClick={() => setContractDraft(contract)}
                            >
                              <Pencil size={10} aria-hidden="true" />
                              Editar
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-xs text-danger-700"
                              onClick={() => setCancelTarget(contract)}
                              disabled={closed}
                            >
                              <Ban size={10} aria-hidden="true" />
                              Cancelar
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            </>
          )}
        </>
      ) : null}

      {openStudentId ? (
        <StudentDrawer
          key={openStudentId}
          studentId={openStudentId}
          onClose={() => setOpenStudentId(null)}
          onActionRegistered={() => reload()}
        />
      ) : null}

      {renegotiation ? (
        <RenegotiationModal
          key={`deal-${renegotiation.studentId}-${renegotiation.dueDate}`}
          receivable={renegotiation}
          onClose={() => setRenegotiation(null)}
          onSaved={() => {
            setRenegotiation(null);
            reload();
          }}
        />
      ) : null}

      {contractDraft !== undefined ? (
        <ContractModal
          key={contractDraft?.id ?? "new"}
          contract={contractDraft}
          units={unitsForModal}
          onClose={() => setContractDraft(undefined)}
          onSaved={() => {
            setContractDraft(undefined);
            reload();
          }}
        />
      ) : null}

      {cancelTarget ? (
        <CancelContractModal
          key={`cancel-${cancelTarget.id}`}
          contract={cancelTarget}
          onClose={() => setCancelTarget(null)}
          onSaved={() => {
            setCancelTarget(null);
            reload();
          }}
        />
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Modal base                                                          */
/* ------------------------------------------------------------------ */

interface ModalShellProps {
  eyebrow: string;
  title: string;
  subtitle?: ReactNode;
  busy: boolean;
  onClose: () => void;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
  children: ReactNode;
  footer: ReactNode;
}

function ModalShell({
  eyebrow,
  title,
  subtitle,
  busy,
  onClose,
  onSubmit,
  children,
  footer,
}: ModalShellProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const busyRef = useRef(busy);
  busyRef.current = busy;

  useEffect(() => {
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !busyRef.current) {
        event.stopPropagation();
        onCloseRef.current();
      }
      if (event.key === "Tab" && panelRef.current) {
        const focusable = panelRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])',
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, []);

  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4">
      <div
        className="animate-fade absolute inset-0 bg-ink-950/45"
        onClick={() => {
          if (!busy) onClose();
        }}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="finance-modal-title"
        className="animate-rise relative flex max-h-[calc(100vh-2rem)] w-full max-w-[560px] flex-col overflow-hidden rounded-card border border-ink-100 bg-[#FFFDF8] shadow-pop"
      >
        <div className="flex items-start justify-between gap-4 border-b border-ink-100 p-5 pb-4">
          <div className="min-w-0">
            <p className="font-mono text-[8.5px] uppercase tracking-[0.16em] text-beam-700">
              {eyebrow}
            </p>
            <h2
              id="finance-modal-title"
              className="mt-1.5 font-display text-[23px] font-medium leading-none text-ink-900"
            >
              {title}
            </h2>
            {subtitle ? (
              <p className="mt-1.5 text-[12px] leading-relaxed text-ink-500">{subtitle}</p>
            ) : null}
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-md p-1 text-ink-500 transition-colors hover:bg-ink-50 hover:text-ink-700"
            aria-label="Fechar formulário"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-ink-100 bg-ink-50/60 px-5 py-3.5">
            {footer}
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}

function MoneyField({
  id,
  label,
  value,
  onChange,
  hint,
  required = false,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  required?: boolean;
}) {
  return (
    <div>
      <label htmlFor={id} className="label">
        {label}
      </label>
      <div className="relative">
        <span
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-[10px] text-ink-500"
          aria-hidden="true"
        >
          R$
        </span>
        <input
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="field pl-9 tabular-nums"
          inputMode="decimal"
          placeholder="0,00"
          required={required}
        />
      </div>
      {hint ? <p className="mt-1.5 text-[10.5px] leading-relaxed text-ink-500">{hint}</p> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Acordo                                                              */
/* ------------------------------------------------------------------ */

function RenegotiationModal({
  receivable,
  onClose,
  onSaved,
}: {
  receivable: ReceivableItem;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [agreed, setAgreed] = useState(centsToInput(receivable.amountCents));
  const [installments, setInstallments] = useState("1");
  const [firstDueDate, setFirstDueDate] = useState(todayISO());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    const agreedCents = parseMoneyToCents(agreed);
    if (agreedCents === null || agreedCents <= 0) {
      setError("Informe um valor acordado maior que zero.");
      return;
    }
    const parsedInstallments = Number(installments);
    if (
      !Number.isFinite(parsedInstallments) ||
      parsedInstallments < 1 ||
      parsedInstallments > 24
    ) {
      setError("O número de parcelas precisa ficar entre 1 e 24.");
      return;
    }
    if (!firstDueDate) {
      setError("Informe o primeiro vencimento do acordo.");
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await createRenegotiation({
        studentId: receivable.studentId,
        originalAmountCents: receivable.amountCents,
        agreedAmountCents: agreedCents,
        installments: Math.round(parsedInstallments),
        firstDueDate,
      });
      toast.push(`Acordo de ${receivable.studentName} registrado.`, "success");
      onSaved();
    } catch (cause) {
      const message = errorMessage(cause);
      setError(message);
      toast.push(message, "error");
      setBusy(false);
    }
  }

  return (
    <ModalShell
      eyebrow="Recebíveis · acordo"
      title="Registrar acordo"
      subtitle={`${receivable.studentName} · ${receivable.unitName}`}
      busy={busy}
      onClose={onClose}
      onSubmit={handleSubmit}
      footer={
        <>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            disabled={busy}
          >
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
            {busy ? <LoaderCircle size={13} className="animate-spin" aria-hidden="true" /> : null}
            {busy ? "Registrando…" : "Registrar acordo"}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between border border-ink-100 bg-ink-50 px-3.5 py-3">
          <div>
            <p className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-ink-500">
              Valor original em aberto
            </p>
            <p className="mt-1 font-display text-[20px] font-medium text-ink-900 tabular-nums">
              {formatBRL(receivable.amountCents)}
            </p>
          </div>
          <div className="text-right">
            <p className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-ink-500">
              Vencimento
            </p>
            <p className="mt-1 text-[12px] font-medium text-ink-700">
              {formatDateShort(receivable.dueDate)}
            </p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <MoneyField
            id="deal-agreed"
            label="Valor acordado"
            value={agreed}
            onChange={setAgreed}
            required
          />
          <div>
            <label htmlFor="deal-installments" className="label">
              Parcelas
            </label>
            <input
              id="deal-installments"
              type="number"
              min={1}
              max={24}
              step={1}
              inputMode="numeric"
              value={installments}
              onChange={(event) => setInstallments(event.target.value)}
              className="field tabular-nums"
              required
            />
          </div>
        </div>

        <div>
          <label htmlFor="deal-first-due" className="label">
            Primeiro vencimento
          </label>
          <input
            id="deal-first-due"
            type="date"
            value={firstDueDate}
            onChange={(event) => setFirstDueDate(event.target.value)}
            className="field"
            required
          />
        </div>

        <div className="flex items-start gap-2 border border-ink-100 bg-ink-50 px-3.5 py-3">
          <CircleAlert size={14} className="mt-px shrink-0 text-beam-600" aria-hidden="true" />
          <p className="text-[10.5px] leading-relaxed text-ink-600">
            O acordo é só um registro de acompanhamento. O Farol não gera boleto, não altera a
            cobrança e não confirma pagamento.
          </p>
        </div>

        {error ? (
          <p className="flex items-start gap-1.5 text-[11.5px] text-danger-700" role="alert">
            <CircleAlert size={13} className="mt-px shrink-0" aria-hidden="true" />
            {error}
          </p>
        ) : null}
      </div>
    </ModalShell>
  );
}

/* ------------------------------------------------------------------ */
/* Contrato                                                            */
/* ------------------------------------------------------------------ */

function ContractModal({
  contract,
  units,
  onClose,
  onSaved,
}: {
  contract: SupplierContractItem | null;
  units: [string, string][];
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const editing = contract !== null;

  const [supplier, setSupplier] = useState(contract?.supplier ?? "");
  const [category, setCategory] = useState(contract?.category ?? "");
  const [unitId, setUnitId] = useState(contract?.unitId ?? "");
  const [monthlyValue, setMonthlyValue] = useState(
    centsToInput(contract?.monthlyValueCents ?? null),
  );
  const [startsAt, setStartsAt] = useState(toDateInput(contract?.startsAt));
  const [endsAt, setEndsAt] = useState(toDateInput(contract?.endsAt));
  const [autoRenew, setAutoRenew] = useState(contract?.autoRenew ?? false);
  const [noticeDays, setNoticeDays] = useState(String(contract?.noticeDays ?? 30));
  const [nextAdjustmentAt, setNextAdjustmentAt] = useState(
    toDateInput(contract?.nextAdjustmentAt),
  );
  const [adjustmentIndex, setAdjustmentIndex] = useState(contract?.adjustmentIndex ?? "");
  const [documentUrl, setDocumentUrl] = useState(contract?.documentUrl ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    if (!supplier.trim() || !category.trim()) {
      setError("Informe o fornecedor e a categoria do contrato.");
      return;
    }
    const monthlyValueCents = parseMoneyToCents(monthlyValue);
    if (monthlyValueCents === null || monthlyValueCents <= 0) {
      setError("Informe um valor mensal maior que zero.");
      return;
    }
    const parsedNotice = Number(noticeDays);
    if (!Number.isFinite(parsedNotice) || parsedNotice < 0 || parsedNotice > 365) {
      setError("O aviso prévio precisa ficar entre 0 e 365 dias.");
      return;
    }

    const body: UpsertSupplierContractRequest = {
      supplier: supplier.trim(),
      category: category.trim(),
      unitId: unitId || null,
      monthlyValueCents,
      startsAt: startsAt || null,
      endsAt: endsAt || null,
      autoRenew,
      noticeDays: Math.round(parsedNotice),
      nextAdjustmentAt: nextAdjustmentAt || null,
      adjustmentIndex: adjustmentIndex.trim() || null,
      documentUrl: documentUrl.trim() || null,
    };

    setBusy(true);
    setError(null);
    try {
      if (editing) {
        await updateContract(contract.id, body);
        toast.push("Contrato atualizado.", "success");
      } else {
        await createContract(body);
        toast.push("Contrato cadastrado.", "success");
      }
      onSaved();
    } catch (cause) {
      const message = errorMessage(cause);
      setError(message);
      toast.push(message, "error");
      setBusy(false);
    }
  }

  return (
    <ModalShell
      eyebrow="Contratos · fornecedor"
      title={editing ? "Editar contrato" : "Novo contrato"}
      subtitle={
        editing
          ? contract.supplier
          : "Cadastro manual para acompanhar renovação, aviso e reajuste."
      }
      busy={busy}
      onClose={onClose}
      onSubmit={handleSubmit}
      footer={
        <>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            disabled={busy}
          >
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
            {busy ? <LoaderCircle size={13} className="animate-spin" aria-hidden="true" /> : null}
            {busy ? "Salvando…" : editing ? "Salvar contrato" : "Cadastrar contrato"}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="contract-supplier" className="label">
              Fornecedor
            </label>
            <input
              id="contract-supplier"
              value={supplier}
              onChange={(event) => setSupplier(event.target.value)}
              className="field"
              placeholder="Ex.: Fornecedor X"
              autoComplete="off"
              required
            />
          </div>
          <div>
            <label htmlFor="contract-category" className="label">
              Categoria
            </label>
            <input
              id="contract-category"
              list="contract-categories"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              className="field"
              placeholder="Ex.: Manutenção"
              autoComplete="off"
              required
            />
            <datalist id="contract-categories">
              {CATEGORY_SUGGESTIONS.map((option) => (
                <option key={option} value={option} />
              ))}
            </datalist>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="contract-unit" className="label">
              Unidade <span className="font-normal normal-case tracking-normal text-ink-500">opcional</span>
            </label>
            <div className="relative">
              <select
                id="contract-unit"
                value={unitId}
                onChange={(event) => setUnitId(event.target.value)}
                className="field appearance-none pr-8"
              >
                <option value="">Todas as unidades</option>
                {units.map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={12}
                className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-500"
                aria-hidden="true"
              />
            </div>
          </div>
          <MoneyField
            id="contract-value"
            label="Valor mensal"
            value={monthlyValue}
            onChange={setMonthlyValue}
            required
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="contract-start" className="label">
              Início
            </label>
            <input
              id="contract-start"
              type="date"
              value={startsAt}
              onChange={(event) => setStartsAt(event.target.value)}
              className="field"
            />
          </div>
          <div>
            <label htmlFor="contract-end" className="label">
              Fim
            </label>
            <input
              id="contract-end"
              type="date"
              value={endsAt}
              onChange={(event) => setEndsAt(event.target.value)}
              className="field"
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="contract-notice" className="label">
              Aviso prévio (dias)
            </label>
            <input
              id="contract-notice"
              type="number"
              min={0}
              max={365}
              step={1}
              inputMode="numeric"
              value={noticeDays}
              onChange={(event) => setNoticeDays(event.target.value)}
              className="field tabular-nums"
            />
          </div>
          <div className="flex items-end pb-2">
            <label htmlFor="contract-auto-renew" className="flex cursor-pointer items-center gap-2.5">
              <input
                id="contract-auto-renew"
                type="checkbox"
                checked={autoRenew}
                onChange={(event) => setAutoRenew(event.target.checked)}
                className="h-4 w-4 rounded border-ink-300 accent-brand-600"
              />
              <span className="text-[11.5px] font-medium text-ink-800">Renovação automática</span>
            </label>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="contract-adjust" className="label">
              Próximo reajuste
            </label>
            <input
              id="contract-adjust"
              type="date"
              value={nextAdjustmentAt}
              onChange={(event) => setNextAdjustmentAt(event.target.value)}
              className="field"
            />
          </div>
          <div>
            <label htmlFor="contract-index" className="label">
              Índice
            </label>
            <input
              id="contract-index"
              value={adjustmentIndex}
              onChange={(event) => setAdjustmentIndex(event.target.value)}
              className="field"
              placeholder="Ex.: IPCA, IGP-M, fixo"
              autoComplete="off"
            />
          </div>
        </div>

        <div>
          <label htmlFor="contract-document" className="label">
            Documento (URL)
          </label>
          <input
            id="contract-document"
            type="url"
            value={documentUrl}
            onChange={(event) => setDocumentUrl(event.target.value)}
            className="field"
            placeholder="https://…"
            autoComplete="off"
          />
        </div>

        {error ? (
          <p className="flex items-start gap-1.5 text-[11.5px] text-danger-700" role="alert">
            <CircleAlert size={13} className="mt-px shrink-0" aria-hidden="true" />
            {error}
          </p>
        ) : null}
      </div>
    </ModalShell>
  );
}

function CancelContractModal({
  contract,
  onClose,
  onSaved,
}: {
  contract: SupplierContractItem;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await updateContract(contract.id, { status: "cancelled" });
      toast.push(`Contrato de ${contract.supplier} cancelado.`, "success");
      onSaved();
    } catch (cause) {
      const message = errorMessage(cause);
      setError(message);
      toast.push(message, "error");
      setBusy(false);
    }
  }

  return (
    <ModalShell
      eyebrow="Contratos · cancelamento"
      title="Cancelar contrato"
      subtitle={contract.supplier}
      busy={busy}
      onClose={onClose}
      onSubmit={handleSubmit}
      footer={
        <>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            disabled={busy}
          >
            Voltar
          </button>
          <button
            type="submit"
            className="btn btn-sm bg-danger-500 text-white hover:bg-danger-700"
            disabled={busy}
          >
            {busy ? <LoaderCircle size={13} className="animate-spin" aria-hidden="true" /> : null}
            {busy ? "Cancelando…" : "Cancelar contrato"}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-[12px] leading-relaxed text-ink-700">
          O contrato fica marcado como <strong className="font-semibold">cancelado</strong> e
          deixa de aparecer nos alertas de renovação e reajuste. Nenhum pagamento é executado e
          nenhum dado é apagado.
        </p>
        <div className="border border-ink-100 bg-ink-50 px-3.5 py-3 text-[11px] leading-relaxed text-ink-600">
          <p>
            <span className="font-mono text-[8.5px] uppercase tracking-[0.1em] text-ink-500">
              Categoria
            </span>{" "}
            {contract.category}
          </p>
          <p className="mt-1">
            <span className="font-mono text-[8.5px] uppercase tracking-[0.1em] text-ink-500">
              Valor
            </span>{" "}
            {formatBRL(contract.monthlyValueCents)} / mês
          </p>
        </div>

        {error ? (
          <p className="flex items-start gap-1.5 text-[11.5px] text-danger-700" role="alert">
            <CircleAlert size={13} className="mt-px shrink-0" aria-hidden="true" />
            {error}
          </p>
        ) : null}
      </div>
    </ModalShell>
  );
}
