import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ActionKind, ActionOutcome, ActionRecord, PaymentStatus, QueueItem } from "@shared/contracts";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Check,
  CircleAlert,
  Copy,
  Mail,
  MapPin,
  Phone,
  RotateCcw,
  X,
} from "lucide-react";
import { ActionSheet } from "@/components/ActionSheet";
import { AttendanceSpark } from "@/components/AttendanceSpark";
import { ChartTooltip } from "@/components/ChartTooltip";
import { EmptyState } from "@/components/EmptyState";
import { OutreachBrief } from "@/components/OutreachBrief";
import { RiskBadge } from "@/components/RiskBadge";
import { ScoreRing } from "@/components/ScoreRing";
import { Skeleton, SkeletonText } from "@/components/Skeleton";
import { Timeline } from "@/components/Timeline";
import { WhatsAppButton } from "@/components/WhatsAppButton";
import { createAction, getStudent } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useAsync, useToast } from "@/lib/hooks";
import { capitalize, nicheOf } from "@/lib/niche";
import {
  ACTION_KIND_LABEL,
  daysSince,
  formatBRL,
  formatDateShort,
  formatNumber,
  formatPoints,
  formatSchedule,
  formatTenure,
  OUTCOME_LABEL,
  OUTCOME_SHORT,
  OUTCOME_TONE,
  PAYMENT_STATUS_LABEL,
  phoneHref,
  relativeDay,
  relativeTime,
  RISK_COLOR,
  type StatusTone,
} from "@/lib/format";

const TABS = [
  { id: "resumo", label: "Resumo" },
  { id: "abordagem", label: "Abordagem" },
  { id: "historico", label: "Histórico" },
  { id: "financeiro", label: "Financeiro" },
  { id: "acoes", label: "Ações" },
] as const;

type TabId = (typeof TABS)[number]["id"];

const TONE_CLASS: Record<StatusTone, string> = {
  neutral: "border-ink-200 bg-ink-50 text-ink-600",
  positive: "border-ok-500/25 bg-ok-50 text-ok-700",
  warning: "border-warn-500/25 bg-warn-50 text-warn-700",
  danger: "border-danger-500/25 bg-danger-50 text-danger-700",
  brand: "border-brand-200 bg-brand-50 text-brand-700",
};

const PAYMENT_TONE: Record<PaymentStatus, StatusTone> = {
  paid: "positive",
  late: "danger",
  open: "neutral",
};

function Pill({ tone, children }: { tone: StatusTone; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-[3px] border px-1.5 py-[3px] font-mono text-[9px] uppercase tracking-[0.08em]",
        TONE_CLASS[tone],
      )}
    >
      {children}
    </span>
  );
}

interface StudentDrawerProps {
  studentId: string;
  onClose: () => void;
  onActionRegistered?: (student: QueueItem) => void;
}

export function StudentDrawer({ studentId, onClose, onActionRegistered }: StudentDrawerProps) {
  const { data, error, loading, reload } = useAsync(() => getStudent(studentId), [studentId]);
  const niche = nicheOf(data?.niche ?? "academia");
  const [tab, setTab] = useState<TabId>("resumo");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const toast = useToast();

  useEffect(() => {
    setTab("resumo");
  }, [studentId]);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const sheetOpenRef = useRef(sheetOpen);
  useEffect(() => {
    sheetOpenRef.current = sheetOpen;
  }, [sheetOpen]);

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !sheetOpenRef.current) {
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

  async function handleAction(
    outcome: ActionOutcome,
    note: string,
    kind: ActionKind,
  ): Promise<void> {
    const response = await createAction({
      studentId,
      kind,
      outcome,
      note: note ? note : null,
    });
    toast.push(
      outcome === "returned"
        ? "Retorno registrado. Aluno marcado como recuperado."
        : kind === "whatsapp" && outcome === "reached"
          ? "Contato por WhatsApp registrado."
          : "Ação registrada na ficha do aluno.",
      outcome === "returned" ? "success" : "info",
    );
    setSheetOpen(false);
    onActionRegistered?.(response.student);
    reload();
  }

  async function copyScript() {
    if (!data) return;
    try {
      await navigator.clipboard.writeText(data.script);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="animate-fade absolute inset-0 bg-ink-950/40"
        onMouseDown={onClose}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={data ? `Detalhe de ${data.name}` : "Detalhe do aluno"}
        className="animate-drawer relative flex h-full w-full max-w-[560px] flex-col border-l border-ink-100 bg-[#FFFDF8] shadow-pop"
      >
        {/* Header escuro */}
        <div className="relative shrink-0 bg-ink-900 px-5 pb-5 pt-4 text-white">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-ink-400">
              Ficha do aluno
            </span>
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              className="rounded-md p-1.5 text-ink-300 transition-colors hover:bg-white/10 hover:text-white"
              aria-label="Fechar detalhe do aluno"
            >
              <X size={17} aria-hidden="true" />
            </button>
          </div>

          {loading && !data ? (
            <div className="mt-3 flex items-center gap-4">
              <Skeleton className="h-12 w-12 rounded-full bg-white/10" />
              <div className="flex-1 space-y-2">
                <div className="h-4 w-40 rounded bg-white/10" />
                <div className="h-3 w-56 rounded bg-white/10" />
              </div>
              <Skeleton className="h-16 w-16 rounded-full bg-white/10" />
            </div>
          ) : data ? (
            <>
              <div className="mt-2.5 flex items-start justify-between gap-4">
                <div className="flex min-w-0 items-start gap-3.5">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/10 text-[15px] font-semibold">
                    {data.initials}
                  </div>
                  <div className="min-w-0">
                    <h2 className="truncate font-display text-[24px] font-medium leading-none tracking-[-0.015em]">
                      {data.name}
                    </h2>
                    <p className="mt-1.5 truncate text-[11.5px] text-ink-300">
                      {data.planName} · {data.unitName}
                      {data.className ? ` · ${data.className}` : ""}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[10.5px] text-ink-300">
                      <RiskBadge band={data.riskBand} withPrefix />
                      <span className="inline-flex items-center gap-1 font-mono text-[9px] uppercase tracking-[0.08em]">
                        <MapPin size={10} aria-hidden="true" />
                        {formatTenure(data.tenureDays)} de casa
                      </span>
                    </div>
                  </div>
                </div>
                <div className="shrink-0 pt-0.5">
                  <ScoreRing score={data.riskScore} band={data.riskBand} size={64} onDark />
                  <p className="mt-1.5 text-center font-mono text-[8.5px] uppercase tracking-[0.14em] text-ink-400">
                    score
                  </p>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[9px] uppercase tracking-[0.06em] text-ink-300">
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <Mail size={10} className="shrink-0" aria-hidden="true" />
                  <span className="truncate normal-case tracking-normal">{data.email}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Phone size={10} aria-hidden="true" />
                  {data.phone}
                </span>
                <span className="text-ink-400">
                  última visita {relativeDay(data.lastVisitAt)}
                </span>
              </div>
            </>
          ) : (
            <div className="mt-3 flex items-center gap-2 text-[12px] text-ink-300">
              <CircleAlert size={14} aria-hidden="true" />
              Não foi possível carregar a ficha.
            </div>
          )}
        </div>

        {error && !data ? (
          <div className="flex flex-1 flex-col items-center justify-center p-6">
            <EmptyState
              icon={<CircleAlert size={18} aria-hidden="true" />}
              title="Não foi possível carregar a ficha"
              description={error}
              action={
                <div className="flex gap-2">
                  <button type="button" className="btn btn-outline btn-sm" onClick={onClose}>
                    Fechar
                  </button>
                  <button type="button" className="btn btn-primary btn-sm" onClick={reload}>
                    Tentar de novo
                  </button>
                </div>
              }
            />
          </div>
        ) : loading && !data ? (
          <div className="flex-1 space-y-4 p-5">
            <SkeletonText lines={2} />
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, index) => (
                <Skeleton key={index} className="h-12 w-full" />
              ))}
            </div>
            <Skeleton className="h-32 w-full" />
          </div>
        ) : data ? (
          <>
            <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-ink-100 px-3">
              {TABS.map((item) => {
                const active = tab === item.id;
                const count =
                  item.id === "historico"
                    ? data.timeline.length
                    : item.id === "acoes"
                      ? data.actions.length
                      : undefined;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setTab(item.id)}
                    className={cn(
                      "relative h-10 shrink-0 px-3 font-mono text-[9.5px] uppercase tracking-[0.1em] transition-colors",
                      active ? "text-ink-900" : "text-ink-500 hover:text-ink-800",
                    )}
                  >
                    {item.label}
                    {count !== undefined ? (
                      <span className="ml-1.5 text-[9px] tracking-normal tabular-nums text-ink-500">
                        {count}
                      </span>
                    ) : null}
                    {active ? (
                      <span className="absolute inset-x-3 bottom-0 h-[2px] bg-beam-500" />
                    ) : null}
                  </button>
                );
              })}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto">
              {tab === "resumo" ? (
                <div className="space-y-5 p-5">
                  <section className="grid grid-cols-2 gap-x-4 gap-y-3">
                    <Fact label={capitalize(niche.vocabulary.plan)} value={`${data.planName} · ${formatBRL(data.planValueCents)}`} />
                    <Fact label={capitalize(niche.vocabulary.class)} value={data.className ? `${data.className}${data.classSchedule ? ` · ${data.classSchedule}` : ""}` : `Sem ${niche.vocabulary.class} fixa`} />
                    <Fact label={capitalize(niche.vocabulary.instructor)} value={data.instructor ?? "Não definido"} />
                    <Fact label="Aluno desde" value={formatDateShort(data.joinedAt)} />
                    <Fact label={`${capitalize(niche.vocabulary.attendancePlural)} 30d`} value={`${formatNumber(data.attendance30d)} ${data.attendance30d === 1 ? niche.vocabulary.attendance : niche.vocabulary.attendancePlural}`} />
                    <Fact label="Valor em risco" value={formatBRL(data.valueAtRiskCents)} emphasis />
                  </section>

                  <section>
                    <div className="mb-2.5 flex items-baseline justify-between">
                      <h3 className="font-display text-[16px] font-medium text-ink-900">
                        Por que está na fila
                      </h3>
                      <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-ink-500 tabular-nums">
                        score {formatNumber(data.riskScore)}/100
                      </span>
                    </div>
                    <div className="space-y-2.5">
                      {data.scoreBreakdown.length === 0 ? (
                        <p className="text-[12px] text-ink-500">Nenhum sinal relevante no momento.</p>
                      ) : (
                        data.scoreBreakdown.map((reason) => {
                          const ratio = reason.max > 0 ? reason.points / reason.max : 0;
                          return (
                            <div key={reason.code}>
                              <div className="flex items-baseline justify-between gap-3">
                                <span className="text-[11.5px] text-ink-700">{reason.label}</span>
                                <span className="text-[10.5px] text-ink-500 tabular-nums">
                                  {formatPoints(reason.points)}
                                  <span className="text-ink-500"> / {formatNumber(reason.max)}</span>
                                </span>
                              </div>
                              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-ink-100">
                                <div
                                  className="h-full rounded-full"
                                  style={{
                                    width: `${ratio > 0 ? Math.min(100, Math.max(2, ratio * 100)) : 0}%`,
                                    backgroundColor: RISK_COLOR[data.riskBand],
                                  }}
                                />
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </section>

                  <section>
                    <div className="mb-2 flex items-baseline justify-between">
                      <h3 className="font-display text-[16px] font-medium text-ink-900">
                        {capitalize(niche.vocabulary.attendancePlural)} — 12 semanas
                      </h3>
                      <span className="font-mono text-[8.5px] uppercase tracking-[0.1em] text-ink-500">
                        linha = média do aluno
                      </span>
                    </div>
                    {data.attendanceSeries.length === 0 ? (
                      <p className="border border-dashed border-ink-200 p-4 text-[12px] text-ink-500">
                        Sem registros de {niche.vocabulary.attendance} suficientes para montar a série.
                      </p>
                    ) : (
                      <div className="h-[150px] w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <ComposedChart
                            data={data.attendanceSeries}
                            margin={{ top: 6, right: 4, bottom: 0, left: -24 }}
                          >
                            <CartesianGrid vertical={false} stroke="#e6e1d5" />
                            <XAxis
                              dataKey="weekLabel"
                              tick={{
                                fontSize: 8.5,
                                fill: "#748c8f",
                                fontFamily: "JetBrains Mono, ui-monospace, monospace",
                              }}
                              axisLine={false}
                              tickLine={false}
                              interval={0}
                              dy={4}
                            />
                            <YAxis
                              width={30}
                              tick={{
                                fontSize: 9,
                                fill: "#748c8f",
                                fontFamily: "JetBrains Mono, ui-monospace, monospace",
                              }}
                              axisLine={false}
                              tickLine={false}
                              allowDecimals={false}
                            />
                            <Tooltip
                              content={<ChartTooltip />}
                              cursor={{ fill: "#f7f3ea" }}
                            />
                            <Bar
                              dataKey="visits"
                              name="Visitas"
                              fill="#1f6256"
                              radius={[2, 2, 0, 0]}
                              maxBarSize={16}
                              isAnimationActive={false}
                            />
                            <Line
                              type="monotone"
                              dataKey="baseline"
                              name="Média"
                              stroke="#a3b5b6"
                              strokeWidth={1.5}
                              strokeDasharray="4 4"
                              dot={false}
                              isAnimationActive={false}
                            />
                          </ComposedChart>
                        </ResponsiveContainer>
                      </div>
                    )}
                  </section>

                  <section className="border border-ink-100 bg-ink-50 p-4">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[8.5px] uppercase tracking-[0.16em] text-brand-700">
                        Roteiro de ligação
                      </span>
                      <button
                        type="button"
                        onClick={() => void copyScript()}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.08em] text-ink-500 transition-colors hover:text-ink-900"
                        aria-label="Copiar roteiro de ligação"
                      >
                        {copied ? <Check size={10} aria-hidden="true" /> : <Copy size={10} aria-hidden="true" />}
                        {copied ? "Copiado" : "Copiar"}
                      </button>
                    </div>
                    <p className="mt-2 font-display text-[14px] italic leading-relaxed text-ink-700">
                      {data.script}
                    </p>
                  </section>

                  {data.classes.length > 0 ? (
                    <section>
                      <h3 className="mb-2 font-display text-[16px] font-medium text-ink-900">
                        {capitalize(niche.vocabulary.classPlural)}
                      </h3>
                      <div className="border-t border-ink-100">
                        {data.classes.map((item) => (
                          <div
                            key={item.id}
                            className="flex items-center justify-between border-b border-ink-100 px-1 py-2.5"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-[11.5px] font-medium text-ink-800">{item.name}</p>
                              <p className="font-mono text-[9px] uppercase tracking-[0.06em] text-ink-500">
                                {formatSchedule(item.weekdayLabel, item.startTime)} · {item.instructor}
                              </p>
                            </div>
                            <span className="shrink-0 font-mono text-[10px] text-ink-500 tabular-nums">
                              {item.enrolled}/{item.capacity}
                            </span>
                          </div>
                        ))}
                      </div>
                    </section>
                  ) : null}

                  <section>
                    <h3 className="mb-2 font-display text-[16px] font-medium text-ink-900">
                      {capitalize(niche.vocabulary.attendancePlural)} recentes
                    </h3>
                    <AttendanceSpark series={data.attendanceSeries.slice(-12)} className="h-10" />
                    <p className="mt-1.5 font-mono text-[8.5px] uppercase tracking-[0.08em] text-ink-500">
                      Últimos {data.attendance.length} registros · {formatNumber(data.attendance30d)}{" "}
                      {data.attendance30d === 1
                        ? niche.vocabulary.attendance
                        : niche.vocabulary.attendancePlural}{" "}
                      em 30 dias
                    </p>
                  </section>
                </div>
              ) : null}

              {tab === "abordagem" ? (
                <div className="p-5">
                  <OutreachBrief plan={data.outreach} />
                </div>
              ) : null}

              {tab === "historico" ? (
                <div className="p-5">
                  <Timeline events={data.timeline} />
                </div>
              ) : null}

              {tab === "financeiro" ? (
                <div className="p-5">
                  <div className="mb-4 flex items-center justify-between border border-ink-100 bg-ink-50 px-3.5 py-3">
                    <div>
                      <p className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-ink-500">
                        Mensalidade
                      </p>
                      <p className="mt-1 font-display text-[20px] font-medium text-ink-900 tabular-nums">
                        {formatBRL(data.planValueCents)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-ink-500">
                        Em atraso
                      </p>
                      <p className="mt-1 font-display text-[20px] font-medium text-danger-700 tabular-nums">
                        {formatBRL(
                          data.payments
                            .filter((payment) => payment.status === "late")
                            .reduce((sum, payment) => sum + payment.amountCents, 0),
                        )}
                      </p>
                    </div>
                  </div>

                  {data.payments.length === 0 ? (
                    <EmptyState
                      icon={<CircleAlert size={16} aria-hidden="true" />}
                      title="Sem cobranças registradas"
                      description="Nenhum pagamento apareceu para este aluno."
                      compact
                    />
                  ) : (
                    <table className="table-farol">
                      <thead>
                        <tr>
                          <th className="!pl-0">Vencimento</th>
                          <th>Valor</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.payments.map((payment) => (
                          <tr key={payment.id}>
                            <td className="!pl-0">
                              <span className="text-[12px] text-ink-800">
                                {formatDateShort(payment.dueDate)}
                              </span>
                              {payment.paidAt ? (
                                <span className="ml-2 text-[10.5px] text-ink-500">
                                  pago {formatDateShort(payment.paidAt)}
                                </span>
                              ) : null}
                            </td>
                            <td className="tabular-nums text-ink-800">
                              {formatBRL(payment.amountCents)}
                            </td>
                            <td>
                              <Pill tone={PAYMENT_TONE[payment.status]}>
                                {PAYMENT_STATUS_LABEL[payment.status]}
                              </Pill>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              ) : null}

              {tab === "acoes" ? (
                <div className="p-5">
                  {data.actions.length === 0 ? (
                    <EmptyState
                      icon={<Phone size={16} aria-hidden="true" />}
                      title="Nenhuma ação registrada"
                      description="A primeira ligação deste ciclo ainda não aconteceu."
                      compact
                    />
                  ) : (
                    <ul className="space-y-2.5">
                      {data.actions.map((action) => (
                        <ActionItem key={action.id} action={action} />
                      ))}
                    </ul>
                  )}
                </div>
              ) : null}
            </div>

            <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-ink-100 bg-[#FFFDF8] px-5 py-3.5">
              <div className="min-w-0 flex-1 basis-full sm:basis-0">
                <p className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-ink-500">
                  Telefone
                </p>
                <a
                  href={phoneHref(data.phone)}
                  className="truncate text-[13px] font-semibold text-ink-900 hover:text-brand-700 tabular-nums"
                >
                  {data.phone}
                </a>
                <p className="truncate font-mono text-[8.5px] uppercase tracking-[0.08em] text-ink-500">
                  {daysSince(data.lastVisitAt) === null
                    ? "sem visita registrada"
                    : `última visita ${relativeDay(data.lastVisitAt)}`}
                </p>
              </div>
            <div className="flex w-full shrink-0 flex-wrap items-center justify-end gap-2 sm:w-auto sm:flex-nowrap">
              <WhatsAppButton url={data.outreach.whatsappUrl} label="WhatsApp" />
              <a href={phoneHref(data.phone)} className="btn btn-outline btn-sm">
                <Phone size={13} aria-hidden="true" />
                Ligar
              </a>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setSheetOpen(true)}
              >
                Registrar ação
              </button>
            </div>
            </div>
          </>
        ) : null}
      </div>

      {data ? (
        <ActionSheet
          open={sheetOpen}
          studentName={data.name}
          onClose={() => setSheetOpen(false)}
          onSubmit={handleAction}
        />
      ) : null}
    </div>,
    document.body,
  );
}

function Fact({
  label,
  value,
  emphasis = false,
}: {
  label: string;
  value: string;
  emphasis?: boolean;
}) {
  return (
    <div>
      <p className="font-mono text-[8.5px] uppercase tracking-[0.12em] text-ink-500">{label}</p>
      <p
        className={cn(
          "mt-1 truncate text-[12px]",
          emphasis
            ? "font-display text-[15px] font-medium text-beam-700 tabular-nums"
            : "text-ink-800",
        )}
        title={value}
      >
        {value}
      </p>
    </div>
  );
}

function ActionItem({ action }: { action: ActionRecord }) {
  return (
    <li className="border border-ink-100 bg-[#FFFDF8] p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-[3px] border border-ink-200 bg-ink-50 text-ink-500">
            {action.outcome === "returned" ? (
              <RotateCcw size={11} aria-hidden="true" />
            ) : (
              <Phone size={11} aria-hidden="true" />
            )}
          </span>
          <div>
            <p className="text-[11.5px] font-medium text-ink-900">
              {ACTION_KIND_LABEL[action.kind]}
              <span className="font-normal text-ink-500"> · {OUTCOME_SHORT[action.outcome]}</span>
            </p>
            <p className="font-mono text-[8.5px] uppercase tracking-[0.06em] text-ink-500">
              {action.createdBy} · {relativeTime(action.createdAt)}
            </p>
          </div>
        </div>
        <Pill tone={OUTCOME_TONE[action.outcome]}>{OUTCOME_LABEL[action.outcome]}</Pill>
      </div>
      {action.note ? (
        <p className="mt-2 border-l-2 border-ink-100 bg-ink-50 px-2.5 py-1.5 text-[11px] leading-relaxed text-ink-600">
          {action.note}
        </p>
      ) : null}
    </li>
  );
}
