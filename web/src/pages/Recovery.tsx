import { useState } from "react";
import type { ActionRecord } from "@shared/contracts";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  CircleCheckBig,
  LoaderCircle,
  Phone,
  RotateCcw,
  TriangleAlert,
  Wallet,
} from "lucide-react";
import { ChartTooltip } from "@/components/ChartTooltip";
import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { SegmentedControl } from "@/components/SegmentedControl";
import { StatCard } from "@/components/StatCard";
import { getRecovery } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useAsync, usePageTitle } from "@/lib/hooks";
import {
  ACTION_KIND_LABEL,
  formatBRL,
  formatNumber,
  formatPct,
  OUTCOME_LABEL,
  OUTCOME_TONE,
  relativeTime,
  type StatusTone,
} from "@/lib/format";

const TONE_CLASS: Record<StatusTone, string> = {
  neutral: "border-ink-200 bg-ink-50 text-ink-600",
  positive: "border-ok-500/25 bg-ok-50 text-ok-700",
  warning: "border-warn-500/25 bg-warn-50 text-warn-700",
  danger: "border-danger-500/25 bg-danger-50 text-danger-700",
  brand: "border-brand-200 bg-brand-50 text-brand-700",
};

export function Recovery() {
  usePageTitle("Recuperação");
  const [days, setDays] = useState(30);
  const [dimension, setDimension] = useState<"reason" | "kind">("reason");
  const recovery = useAsync(() => getRecovery(days), [days]);
  const data = recovery.data;
  const loading = recovery.loading && !data;
  const breakdown = data
    ? dimension === "reason"
      ? data.byReason
      : data.byKind
    : [];

  if (recovery.error && !data) {
    return (
      <div className="animate-rise">
        <PageHeader title="Recuperação" subtitle="O que o seu contato está rendendo." />
        <div className="card mt-5">
          <EmptyState
            icon={<TriangleAlert size={18} aria-hidden="true" />}
            title="Não foi possível carregar a recuperação"
            description={recovery.error}
            action={
              <button type="button" className="btn btn-primary btn-sm" onClick={recovery.reload}>
                Tentar de novo
              </button>
            }
          />
        </div>
      </div>
    );
  }

  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="Análise · retorno"
        title="Recuperação"
        subtitle="O que o seu contato está rendendo — contato, retorno e dinheiro salvo."
        actions={
          <SegmentedControl
            ariaLabel="Período da recuperação"
            value={String(days)}
            onChange={(value) => setDays(Number(value))}
            options={[
              { value: "30", label: "30 dias" },
              { value: "60", label: "60 dias" },
              { value: "90", label: "90 dias" },
            ]}
          />
        }
      />

      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {loading || !data ? (
          Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="card p-4">
              <div className="skeleton h-2.5 w-24" />
              <div className="skeleton mt-3 h-7 w-16" />
              <div className="skeleton mt-2 h-2.5 w-32" />
            </div>
          ))
        ) : (
          <>
            <StatCard
              label="Contatados"
              value={
                <>
                  {formatNumber(data.contacted)}
                  <span className="ml-1.5 text-[12px] font-medium text-ink-500">alunos</span>
                </>
              }
              hint={`${formatNumber(data.noAnswer)} sem resposta · ${formatNumber(data.pending)} pendentes`}
              icon={<Phone size={15} className="text-ink-500" aria-hidden="true" />}
            />
            <StatCard
              label="Recuperados"
              value={
                <>
                  {formatNumber(data.returned)}
                  <span className="ml-1.5 text-[12px] font-medium text-ink-500">alunos</span>
                </>
              }
              hint={`${formatNumber(data.refused)} recusaram no período`}
              icon={<RotateCcw size={15} className="text-ok-500" aria-hidden="true" />}
            />
            <StatCard
              label="Conversão"
              value={formatPct(data.conversionPct)}
              hint="Contatados que voltaram a frequentar"
              icon={<CircleCheckBig size={15} className="text-ok-500" aria-hidden="true" />}
            />
            <StatCard
              label="R$ salvo"
              value={formatBRL(data.recoveredValueCents)}
              hint="Mensalidades que continuam entrando"
              icon={<Wallet size={15} className="text-beam-600" aria-hidden="true" />}
            />
          </>
        )}
      </div>

      {data && data.planMonthlyFeeCents > 0 ? (
        <section className="card mt-4 flex flex-col gap-4 border-l-2 border-ok-500 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-ok-700">
              Retorno do Farol
            </p>
            <h2 className="mt-1.5 font-display text-[22px] font-medium leading-tight text-ink-900">
              {data.recoveredValueCents > 0 && data.paybackMultiple >= 1
                ? `Cada R$ 1 do plano virou R$ ${data.paybackMultiple.toLocaleString("pt-BR", {
                    minimumFractionDigits: 1,
                    maximumFractionDigits: 1,
                  })} recuperados.`
                : data.recoveredValueCents > 0
                  ? "O retorno já apareceu, mas ainda não cobriu o plano no período."
                  : "Ainda sem retorno registrado neste período."}
            </h2>
            <p className="mt-1.5 max-w-[720px] text-[11.5px] leading-relaxed text-ink-500">
              {formatBRL(data.recoveredValueCents)} em mensalidades recuperadas · plano de{" "}
              {formatBRL(data.planMonthlyFeeCents)}/mês · custo proporcional no período de{" "}
              {formatBRL(data.planCostCents)}. Métrica conservadora: compara o valor mensal
              recuperado com o custo do plano no mesmo período.
            </p>
          </div>
          <div className="shrink-0 border border-ink-100 bg-ink-50 px-4 py-3 text-right">
            <p className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-ink-500">
              Saldo no período
            </p>
            <p
              className={cn(
                "mt-1 font-display text-[24px] font-medium leading-none tabular-nums",
                data.netValueCents >= 0 ? "text-ok-700" : "text-danger-700",
              )}
            >
              {formatBRL(data.netValueCents)}
            </p>
          </div>
        </section>
      ) : null}

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_400px]">
        <section className="card">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-ink-100 px-4 py-3">
            <div>
              <h2 className="font-display text-[17px] font-medium leading-tight text-ink-900">
                Contatados x recuperados
              </h2>
              <p className="mt-1 text-[10.5px] text-ink-500">Semana a semana, no período</p>
            </div>
            <div className="flex items-center gap-3 font-mono text-[8.5px] uppercase tracking-[0.08em] text-ink-500">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-[1px] bg-ink-300" aria-hidden="true" />
                Contatados
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-[1px] bg-brand-600" aria-hidden="true" />
                Recuperados
              </span>
            </div>
          </div>

          {loading ? (
            <div className="p-4">
              <div className="skeleton h-[220px] w-full" />
            </div>
          ) : data && data.series.length > 0 ? (
            <div className="px-2 pb-3 pt-4">
              <div className="h-[220px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.series} margin={{ top: 10, right: 8, bottom: 0, left: -6 }}>
                    <CartesianGrid vertical={false} stroke="#e6e1d5" />
                    <XAxis
                      dataKey="label"
                      tick={{
                        fontSize: 10,
                        fill: "#4c6669",
                        fontFamily: "JetBrains Mono, ui-monospace, monospace",
                      }}
                      axisLine={false}
                      tickLine={false}
                      dy={4}
                    />
                    <YAxis
                      width={34}
                      tick={{
                        fontSize: 10,
                        fill: "#4c6669",
                        fontFamily: "JetBrains Mono, ui-monospace, monospace",
                      }}
                      axisLine={false}
                      tickLine={false}
                      allowDecimals={false}
                    />
                    <Tooltip content={<ChartTooltip />} cursor={{ fill: "#f7f3ea" }} />
                    <Bar
                      dataKey="contacted"
                      name="Contatados"
                      fill="#a3b5b6"
                      radius={[2, 2, 0, 0]}
                      maxBarSize={26}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="returned"
                      name="Recuperados"
                      fill="#1f6256"
                      radius={[2, 2, 0, 0]}
                      maxBarSize={26}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          ) : (
            <EmptyState
              compact
              icon={<Activity size={16} aria-hidden="true" />}
              title="Sem ações no período"
              description="A primeira ação registrada aparece neste gráfico."
            />
          )}
        </section>

        <section className="card">
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-ink-100 px-4 py-3">
            <div>
              <h2 className="font-display text-[17px] font-medium leading-tight text-ink-900">
                Conversão por {dimension === "reason" ? "motivo" : "canal"}
              </h2>
              <p className="mt-1 text-[10.5px] text-ink-500">
                {dimension === "reason"
                  ? "Qual sinal puxa mais retorno"
                  : "Ligação, WhatsApp, e-mail ou visita: o que converte"}
              </p>
            </div>
            <SegmentedControl
              ariaLabel="Agrupar conversão"
              value={dimension}
              onChange={(value) => setDimension(value as "reason" | "kind")}
              options={[
                { value: "reason", label: "Motivo" },
                { value: "kind", label: "Canal" },
              ]}
            />
          </div>
          {loading ? (
            <div className="space-y-3 p-4">
              {Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="skeleton h-6 w-full" />
              ))}
            </div>
          ) : breakdown.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="table-farol">
                <thead>
                  <tr>
                    <th className="!pl-4">{dimension === "reason" ? "Motivo" : "Canal"}</th>
                    <th className="text-right">Contato</th>
                    <th className="text-right">Volta</th>
                    <th className="!pr-4 text-right">Conv.</th>
                  </tr>
                </thead>
                <tbody>
                  {breakdown.map((item) => (
                    <tr key={item.label}>
                      <td className="!pl-4">
                        <p className="text-[11px] text-ink-800">{item.label}</p>
                        <div className="mt-1 h-1 w-20 overflow-hidden rounded-full bg-ink-100">
                          <div
                            className={cn(
                              "h-full rounded-full",
                              item.conversionPct >= 40 ? "bg-ok-500" : "bg-brand-400",
                            )}
                            style={{ width: `${Math.min(100, item.conversionPct)}%` }}
                          />
                        </div>
                      </td>
                      <td className="text-right text-[11px] text-ink-600 tabular-nums">
                        {formatNumber(item.contacted)}
                      </td>
                      <td className="text-right text-[11px] text-ink-600 tabular-nums">
                        {formatNumber(item.returned)}
                      </td>
                      <td className="!pr-4 text-right text-[11px] font-semibold text-ink-900 tabular-nums">
                        {formatPct(item.conversionPct)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              compact
              icon={<Phone size={16} aria-hidden="true" />}
              title={dimension === "reason" ? "Sem motivos contatados" : "Sem canais contatados"}
              description={
                dimension === "reason"
                  ? "Registre ações com desfecho para comparar os motivos."
                  : "Registre ligação, WhatsApp, e-mail ou visita para comparar os canais."
              }
            />
          )}
        </section>
      </div>

      <section className="card mt-4 overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-ink-100 px-4 py-3">
          <div>
            <h2 className="font-display text-[17px] font-medium leading-tight text-ink-900">
              Últimas ações
            </h2>
            <p className="mt-1 text-[10.5px] text-ink-500">
              O desfecho de cada contato registrado
            </p>
          </div>
          {loading ? <LoaderCircle size={14} className="animate-spin text-ink-500" aria-hidden="true" /> : null}
        </div>

        {loading ? (
          <div className="divide-y divide-ink-100">
            {Array.from({ length: 5 }).map((_, index) => (
              <div key={index} className="flex items-center gap-3 px-4 py-3">
                <div className="skeleton h-7 w-7 rounded-full" />
                <div className="flex-1 space-y-1.5">
                  <div className="skeleton h-3 w-40" />
                  <div className="skeleton h-2.5 w-56" />
                </div>
                <div className="skeleton h-4 w-20 rounded-full" />
              </div>
            ))}
          </div>
        ) : data && data.recent.length > 0 ? (
          <ul className="divide-y divide-ink-100">
            {data.recent.map((action) => (
              <RecentAction key={action.id} action={action} />
            ))}
          </ul>
        ) : (
          <EmptyState
            compact
            icon={<Phone size={16} aria-hidden="true" />}
            title="Nenhuma ação registrada no período"
            description="Quando a equipe contatar, o desfecho aparece aqui com data e anotação."
          />
        )}
      </section>
    </div>
  );
}

function RecentAction({ action }: { action: ActionRecord }) {
  return (
    <li className="flex items-start justify-between gap-4 px-4 py-3">
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[3px] border border-ink-200 bg-ink-50 text-ink-500">
          {action.outcome === "returned" ? (
            <RotateCcw size={11} aria-hidden="true" />
          ) : (
            <Phone size={11} aria-hidden="true" />
          )}
        </span>
        <div className="min-w-0">
          <p className="truncate text-[11.5px] text-ink-900">
            <span className="font-semibold">{action.studentName}</span>
            <span className="text-ink-500"> · {ACTION_KIND_LABEL[action.kind]}</span>
          </p>
          <p className="mt-0.5 line-clamp-1 text-[10.5px] text-ink-500">
            {action.note ?? "Sem anotação registrada."}
          </p>
          <p className="mt-0.5 font-mono text-[8.5px] uppercase tracking-[0.06em] text-ink-500">
            {action.createdBy} · {relativeTime(action.createdAt)}
          </p>
        </div>
      </div>
      <span
        className={cn(
          "shrink-0 rounded-[3px] border px-2 py-[3px] font-mono text-[8.5px] uppercase tracking-[0.08em]",
          TONE_CLASS[OUTCOME_TONE[action.outcome]],
        )}
      >
        {OUTCOME_LABEL[action.outcome]}
      </span>
    </li>
  );
}
