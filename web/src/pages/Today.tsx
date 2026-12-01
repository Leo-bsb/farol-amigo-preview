import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { ActionKind, ActionOutcome, QueueItem } from "@shared/contracts";
import {
  ArrowRight,
  ChevronRight,
  CircleAlert,
  CircleCheckBig,
  CircleDot,
  Radar,
  RotateCcw,
  TriangleAlert,
} from "lucide-react";
import { ActionSheet } from "@/components/ActionSheet";
import { ChurnChart } from "@/components/ChurnChart";
import { EmptyState } from "@/components/EmptyState";
import { QueueRow } from "@/components/QueueRow";
import { StatCard } from "@/components/StatCard";
import { StudentDrawer } from "@/components/StudentDrawer";
import { createAction, errorMessage, getDashboard, getProblems } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useAsync, usePageTitle, useToast } from "@/lib/hooks";
import { capitalize, nicheOf } from "@/lib/niche";
import {
  formatBRL,
  formatDateLong,
  formatNumber,
  formatPct,
  formatSignedPct,
  relativeTime,
} from "@/lib/format";

export function Today() {
  usePageTitle("Hoje");
  const dashboard = useAsync(() => getDashboard(), []);
  const problems = useAsync(() => getProblems(7), []);
  const [params, setParams] = useSearchParams();
  const toast = useToast();

  const [queue, setQueue] = useState<QueueItem[] | null>(null);
  const [focusIndex, setFocusIndex] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [sheetStudent, setSheetStudent] = useState<QueueItem | null>(null);
  // Só rola a fila quando o movimento veio do teclado (J/K). No carregamento
  // inicial e em refresh de dados a página deve permanecer no topo.
  const shouldScrollToFocus = useRef(false);

  const drawerId = params.get("aluno");
  const data = dashboard.data;
  const niche = nicheOf(data?.org.segment ?? "academia");
  const items = queue ?? data?.queue ?? [];

  useEffect(() => {
    if (data) setQueue(data.queue);
  }, [data]);

  useEffect(() => {
    setFocusIndex((index) => Math.min(index, Math.max(0, items.length - 1)));
  }, [items.length]);

  useEffect(() => {
    if (!shouldScrollToFocus.current) return;
    shouldScrollToFocus.current = false;
    const item = items[focusIndex];
    if (!item) return;
    document
      .getElementById(`queue-${item.id}`)
      ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [focusIndex, items]);

  function openStudent(id: string) {
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      next.set("aluno", id);
      return next;
    });
  }

  function closeStudent() {
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        next.delete("aluno");
        return next;
      },
      { replace: true },
    );
  }

  async function runAction(
    studentId: string,
    outcome: ActionOutcome,
    note?: string,
    kind: ActionKind = "call",
  ) {
    const snapshot = items;
    const target = items.find((item) => item.id === studentId);
    if (!target) return;
    const optimistic = {
      id: `optimistic-${Date.now()}`,
      studentId,
      studentName: target.name,
      kind,
      outcome,
      note: note ?? null,
      createdBy: "Você",
      createdAt: new Date().toISOString(),
    };

    setBusyId(studentId);
    setQueue((current) =>
      (current ?? snapshot).map((item) =>
        item.id === studentId ? { ...item, lastAction: optimistic } : item,
      ),
    );

    try {
      const response = await createAction({
        studentId,
        kind,
        outcome,
        note: note ? note : null,
      });
      setQueue((current) =>
        (current ?? snapshot).map((item) =>
          item.id === studentId ? { ...item, ...response.student } : item,
        ),
      );
      toast.push(
        outcome === "returned"
          ? "Retorno registrado. Aluno recuperado."
          : outcome === "reached"
            ? kind === "whatsapp"
              ? "Contato por WhatsApp registrado."
              : kind === "call"
                ? "Ligação registrada."
                : "Contato registrado."
            : outcome === "refused"
              ? "Recusa registrada. O aluno não foi cancelado."
              : "Sem resposta registrada.",
        outcome === "returned" ? "success" : "info",
      );
    } catch (cause) {
      setQueue(snapshot);
      throw cause;
    } finally {
      setBusyId(null);
    }
  }

  function quickAction(item: QueueItem, outcome: ActionOutcome) {
    void runAction(item.id, outcome).catch((cause) => {
      toast.push(errorMessage(cause), "error");
    });
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (drawerId || sheetStudent) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (items.length === 0) return;
      const interactive = target?.closest("button, a, [role='button']");
      const key = event.key.toLowerCase();
      if (key === "j" || key === "k") {
        event.preventDefault();
        shouldScrollToFocus.current = true;
        setFocusIndex((index) => {
          const next = key === "j" ? index + 1 : index - 1;
          return Math.max(0, Math.min(items.length - 1, next));
        });
      } else if (event.key === "Enter") {
        if (interactive) return;
        event.preventDefault();
        const item = items[Math.min(focusIndex, items.length - 1)];
        if (item) openStudent(item.id);
      } else if (key === "r") {
        if (interactive) return;
        event.preventDefault();
        const item = items[Math.min(focusIndex, items.length - 1)];
        if (item) quickAction(item, "returned");
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, focusIndex, drawerId, sheetStudent, toast]);

  if (dashboard.error && !data) {
    return (
      <div className="card">
        <EmptyState
          icon={<TriangleAlert size={18} aria-hidden="true" />}
          title="Não foi possível carregar a fila"
          description={dashboard.error}
          action={
            <button type="button" className="btn btn-primary btn-sm" onClick={dashboard.reload}>
              Tentar de novo
            </button>
          }
        />
      </div>
    );
  }

  const stats = data?.stats;
  const snapshotDate = data?.snapshotDate ?? new Date().toISOString();
  const churnDelta = stats ? stats.churnPct - stats.churnPrevPct : 0;
  const aboveBenchmark = stats ? stats.churnPct - stats.benchmarkChurnPct : 0;

  return (
    <div className="animate-rise">
      {/* Faixa de contexto */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {dashboard.loading && !data ? (
          <>
            <div className="skeleton h-4 w-64" />
            <div className="skeleton h-3 w-44" />
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-display text-[20px] font-medium leading-none tracking-[-0.02em] text-ink-900">
                {formatDateLong(snapshotDate)}
              </span>
              <span className="hidden text-ink-300 sm:inline" aria-hidden="true">
                ·
              </span>
              <span className="inline-flex items-center gap-1.5 text-[12px] text-ink-600">
                {stats && stats.highRisk > 0 ? (
                  <span className="relative flex h-2 w-2">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-danger-500 opacity-50" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-danger-500" />
                  </span>
                ) : (
                  <span className="inline-flex h-2 w-2 rounded-full bg-ink-300" aria-hidden="true" />
                )}
                <strong className="font-semibold text-ink-900 tabular-nums">
                  {formatNumber(stats?.highRisk ?? 0)}
                </strong>{" "}
                {stats?.highRisk === 1 ? "aluno" : "alunos"} em risco alto
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[9px] uppercase tracking-[0.08em] text-ink-500">
              <span>
                {data?.lastImport
                  ? `Base sincronizada ${relativeTime(data.lastImport.createdAt)}`
                  : "Base aguardando a primeira importação"}
              </span>
              <span className="text-ink-300" aria-hidden="true">
                ·
              </span>
              <span className="tabular-nums">
                {formatNumber(stats?.actionsThisWeek ?? 0)} contatos esta semana · meta{" "}
                {formatNumber(stats?.actionsTarget ?? 0)}
              </span>
            </div>
          </>
        )}
      </div>

      {problems.data && problems.data.summary.total > 0 ? (
        <Link
          to="/app/problemas"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 border border-beam-500/30 bg-beam-100/70 px-4 py-3 transition-colors hover:border-beam-500/60 hover:bg-beam-100"
        >
          <div className="flex min-w-0 items-start gap-2.5">
            <Radar size={15} className="mt-0.5 shrink-0 text-beam-700" aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-mono text-[8.5px] uppercase tracking-[0.16em] text-beam-700">
                Antecipação · próximos 7 dias
              </p>
              <p className="mt-1 text-[12.5px] leading-snug text-ink-800">
                <strong>{formatNumber(problems.data.summary.total)} problemas previstos</strong>
                {" · "}
                {formatBRL(problems.data.summary.impactCents)} de impacto estimado
                {" · "}
                {formatNumber(problems.data.summary.open)} exigem ação agora
              </p>
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[9px] uppercase tracking-[0.1em] text-beam-700">
            Ver antecipação
            <ChevronRight size={11} aria-hidden="true" />
          </span>
        </Link>
      ) : null}

      {/* StatCards */}
      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {dashboard.loading && !data
          ? Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="card p-4">
                <div className="skeleton h-2.5 w-24" />
                <div className="skeleton mt-3 h-7 w-16" />
                <div className="skeleton mt-2 h-2.5 w-32" />
              </div>
            ))
          : stats && (
              <>
                <StatCard
                  label="Em risco alto"
                  value={
                    <>
                      {formatNumber(stats.highRisk)}
                      <span className="ml-1.5 text-[12px] font-medium text-ink-500">alunos</span>
                    </>
                  }
                  hint={
                    <>
                      <span className="font-semibold text-beam-700 tabular-nums">
                        {formatBRL(stats.valueAtRiskCents)}
                      </span>{" "}
                      em valor projetado (2–3 mensalidades)
                    </>
                  }
                  icon={<TriangleAlert size={15} className="text-danger-500" aria-hidden="true" />}
                />
                <StatCard
                  label="Em risco médio"
                  value={
                    <>
                      {formatNumber(stats.midRisk)}
                      <span className="ml-1.5 text-[12px] font-medium text-ink-500">alunos</span>
                    </>
                  }
                  hint={`${formatNumber(stats.activeStudents)} alunos ativos na base`}
                  icon={<CircleDot size={15} className="text-warn-500" aria-hidden="true" />}
                />
                <StatCard
                  label="Recuperados em 30 dias"
                  value={
                    <>
                      {formatNumber(stats.recovered30d)}
                      <span className="ml-1.5 text-[12px] font-medium text-ink-500">alunos</span>
                    </>
                  }
                  hint={
                    <>
                      <span className="font-semibold text-ok-700 tabular-nums">
                        {formatBRL(stats.recoveredValue30dCents)}
                      </span>{" "}
                      salvos no período
                    </>
                  }
                  icon={<RotateCcw size={15} className="text-ok-500" aria-hidden="true" />}
                />
                <StatCard
                  label="Churn do mês"
                  value={formatPct(stats.churnPct)}
                  delta={
                    churnDelta === 0
                      ? undefined
                      : {
                          value: formatSignedPct(churnDelta),
                          direction: churnDelta > 0 ? "up" : "down",
                          good: churnDelta <= 0,
                        }
                  }
                  hint={
                    <>
                      {aboveBenchmark > 0 ? "Acima" : "Abaixo"} do setor (
                      {formatPct(stats.benchmarkChurnPct)})
                    </>
                  }
                  footer={
                    <div className="relative h-1.5 rounded-full bg-ink-100">
                      <div
                        className={cn(
                          "absolute inset-y-0 left-0 rounded-full",
                          aboveBenchmark > 0 ? "bg-danger-500/80" : "bg-brand-500",
                        )}
                        style={{ width: `${Math.min(100, (stats.churnPct / 10) * 100)}%` }}
                      />
                      <span
                        className="absolute -top-[3px] h-3 w-[2px] rounded bg-ink-400"
                        style={{ left: `${Math.min(100, (stats.benchmarkChurnPct / 10) * 100)}%` }}
                        title={`Benchmark ${formatPct(stats.benchmarkChurnPct)}`}
                      />
                    </div>
                  }
                />
              </>
            )}
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        {/* Fila */}
        <section className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-100 px-4 py-4 sm:px-5">
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
              <h2 className="font-display text-[22px] font-medium leading-none tracking-[-0.02em] text-ink-900">
                Ligar hoje
              </h2>
              <span className="font-mono text-[8.5px] uppercase tracking-[0.1em] text-ink-500">
                ordenado por risco × valor
              </span>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="border border-ink-200 bg-ink-50 px-2 py-1 font-mono text-[9px] uppercase tracking-[0.08em] text-ink-600 tabular-nums">
                {formatNumber(items.length)} {items.length === 1 ? "aluno" : "alunos"}
              </span>
              <Link
                to="/app/alunos"
                className="inline-flex items-center gap-0.5 font-mono text-[9px] uppercase tracking-[0.08em] text-brand-700 hover:text-brand-900"
              >
                Ver base
                <ChevronRight size={11} aria-hidden="true" />
              </Link>
            </div>
          </div>

          {dashboard.loading && !data ? (
            <div>
              {Array.from({ length: 5 }).map((_, index) => (
                <div key={index} className="border-b border-ink-100 px-4 py-4 last:border-0">
                  <div className="flex items-start gap-3">
                    <div className="skeleton h-10 w-10 rounded-full" />
                    <div className="flex-1 space-y-2">
                      <div className="skeleton h-3.5 w-40" />
                      <div className="skeleton h-2.5 w-64" />
                      <div className="flex gap-2 pt-1">
                        <div className="skeleton h-6 w-20" />
                        <div className="skeleton h-6 w-16" />
                      </div>
                    </div>
                    <div className="skeleton h-3 w-20" />
                  </div>
                </div>
              ))}
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              icon={<CircleCheckBig size={19} aria-hidden="true" />}
              title="Nenhum aluno em risco alto. Sua fila está limpa."
              description="Volte segunda às 7h para a próxima lista — ou abra a base completa para revisar os alunos em risco médio."
              action={
                <Link to="/app/alunos" className="btn btn-outline btn-sm">
                  Ver todos os alunos
                  <ArrowRight size={13} aria-hidden="true" />
                </Link>
              }
            />
          ) : (
            <>
              <div className="divide-y divide-ink-100">
                {items.map((item, index) => (
                  <QueueRow
                    key={item.id}
                    item={item}
                    index={index}
                    focused={index === focusIndex}
                    busy={busyId === item.id}
                    onOpen={() => openStudent(item.id)}
                    onAction={(outcome) => quickAction(item, outcome)}
                    onRegister={() => setSheetStudent(item)}
                  />
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ink-100 bg-ink-50/60 px-4 py-2.5 font-mono text-[9px] uppercase tracking-[0.06em] text-ink-500 sm:px-5">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1">
                    <kbd className="kbd">J</kbd>
                    <kbd className="kbd">K</kbd>
                    navegar
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <kbd className="kbd">Enter</kbd>
                    abrir ficha
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <kbd className="kbd">R</kbd>
                    registrar retorno
                  </span>
                </div>
                <span className="text-ink-500">Atalhos valem com a fila em foco.</span>
              </div>
            </>
          )}
        </section>

        {/* Coluna direita */}
        <div className="flex flex-col gap-4 xl:sticky xl:top-[88px] xl:self-start">
          <section className="card">
            <div className="flex items-start justify-between gap-3 px-4 pb-1 pt-4">
              <div>
                <h2 className="font-display text-[17px] font-medium leading-tight text-ink-900">
                  Churn — últimos 6 meses
                </h2>
                <p className="mt-1 text-[10.5px] text-ink-500">
                  Percentual de alunos que saíram no mês
                </p>
              </div>
              {stats ? (
                <span className="border border-ink-200 bg-ink-50 px-1.5 py-1 font-mono text-[10px] font-medium text-ink-700 tabular-nums">
                  {formatPct(stats.churnPct)}
                </span>
              ) : null}
            </div>
            <div className="px-2 pb-3 pt-1">
              {data && data.churnSeries.length > 0 ? (
                <ChurnChart
                  series={data.churnSeries}
                  benchmark={stats?.benchmarkChurnPct ?? 0}
                  height={168}
                />
              ) : (
                <div className="px-2 py-8 text-center text-[11.5px] text-ink-500">
                  Sem histórico de churn para desenhar a série.
                </div>
              )}
            </div>
          </section>

          <section className="card">
            <div className="flex items-center justify-between gap-2 border-b border-ink-100 px-4 py-3">
              <h2 className="font-display text-[17px] font-medium leading-tight text-ink-900">
                {capitalize(niche.vocabulary.classPlural)} em alerta
              </h2>
              <Link
                to="/app/mapa"
                className="inline-flex items-center gap-0.5 font-mono text-[9px] uppercase tracking-[0.08em] text-brand-700 hover:text-brand-900"
              >
                Mapa
                <ChevronRight size={11} aria-hidden="true" />
              </Link>
            </div>
            {data && data.topClasses.length > 0 ? (
              <ul className="divide-y divide-ink-100 px-4">
                {data.topClasses.slice(0, 4).map((item) => (
                  <li key={item.id} className="py-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-[11.5px] font-medium text-ink-900">
                          {item.name}
                        </p>
                        <p className="truncate text-[9.5px] text-ink-500">
                          {item.weekdayLabel} · {item.startTime} · {item.instructor}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-[10px] font-medium text-ink-600 tabular-nums">
                          {item.enrolled}/{item.capacity}
                        </p>
                        {item.highRisk > 0 ? (
                          <p className="text-[9px] font-semibold text-danger-700 tabular-nums">
                            {item.highRisk} em risco
                          </p>
                        ) : (
                          <p className="text-[9px] text-ink-500">sem alerta</p>
                        )}
                      </div>
                    </div>
                    <div className="mt-2 h-1 overflow-hidden rounded-full bg-ink-100">
                      <div
                        className={cn(
                          "h-full rounded-full",
                          item.occupancyPct >= 85 ? "bg-brand-600" : "bg-brand-400",
                        )}
                        style={{ width: `${Math.min(100, item.occupancyPct)}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                compact
                icon={<CircleCheckBig size={16} aria-hidden="true" />}
                title={`Nenhuma ${niche.vocabulary.class} em alerta`}
                description={`A ocupação das ${niche.vocabulary.classPlural} está dentro do esperado.`}
              />
            )}
          </section>

          {data?.lastImport ? (
            <div className="flex items-center gap-2 px-1 text-[10px] text-ink-500">
              <CircleAlert size={11} aria-hidden="true" />
              Última importação: {data.lastImport.fileName} · {formatNumber(data.lastImport.rows)}{" "}
              linhas
            </div>
          ) : null}
        </div>
      </div>

      {drawerId ? (
        <StudentDrawer
          key={drawerId}
          studentId={drawerId}
          onClose={closeStudent}
          onActionRegistered={(student) =>
            setQueue((current) =>
              (current ?? items).map((item) => (item.id === student.id ? { ...item, ...student } : item)),
            )
          }
        />
      ) : null}

      <ActionSheet
        open={sheetStudent !== null}
        studentName={sheetStudent?.name ?? ""}
        onClose={() => setSheetStudent(null)}
        onSubmit={async (outcome, note, kind) => {
          if (!sheetStudent) return;
          await runAction(sheetStudent.id, outcome, note, kind);
          setSheetStudent(null);
        }}
      />
    </div>
  );
}
