import { useMemo } from "react";
import { Activity, Gauge, Target, TriangleAlert, Users } from "lucide-react";
import { ChurnChart } from "@/components/ChurnChart";
import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { StatCard } from "@/components/StatCard";
import { getMap } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useAsync, usePageTitle } from "@/lib/hooks";
import { formatDateLong, formatNumber, formatPct } from "@/lib/format";

const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
/* Maré: brand-100 → brand-700 (tokens da identidade v2). */
const HEAT_SCALE = ["#f7f3ea", "#d7ebe5", "#afd7cc", "#7fbaaf", "#4f9a8c", "#2f7c6d", "#184e45"];

function heatColor(pct: number): string {
  if (pct <= 0) return HEAT_SCALE[0];
  if (pct < 25) return HEAT_SCALE[1];
  if (pct < 45) return HEAT_SCALE[2];
  if (pct < 62) return HEAT_SCALE[3];
  if (pct < 78) return HEAT_SCALE[4];
  if (pct < 92) return HEAT_SCALE[5];
  return HEAT_SCALE[6];
}

export function MapPage() {
  usePageTitle("Mapa de evasão");
  const map = useAsync(() => getMap(), []);
  const data = map.data;

  const heatmap = useMemo(() => {
    const slots = data?.bySlot ?? [];
    const weekdays = Array.from(new Set(slots.map((slot) => slot.weekday))).sort((a, b) => a - b);
    const hours = Array.from(new Set(slots.map((slot) => slot.hour))).sort((a, b) => a - b);
    const cells = new Map(slots.map((slot) => [`${slot.weekday}-${slot.hour}`, slot]));
    return { weekdays, hours, cells };
  }, [data]);

  if (map.error && !data) {
    return (
      <div className="animate-rise">
        <PageHeader title="Mapa de evasão" subtitle="Onde a evasão acontece na sua operação." />
        <div className="card mt-5">
          <EmptyState
            icon={<TriangleAlert size={18} aria-hidden="true" />}
            title="Não foi possível carregar o mapa"
            description={map.error}
            action={
              <button type="button" className="btn btn-primary btn-sm" onClick={map.reload}>
                Tentar de novo
              </button>
            }
          />
        </div>
      </div>
    );
  }

  const totals = data?.totals;
  const loading = map.loading && !data;

  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="Análise · 90 dias"
        title="Mapa de evasão"
        subtitle={
          data
            ? `Onde a evasão acontece · ${formatDateLong(data.snapshotDate)}`
            : "Onde a evasão acontece — por modalidade, tempo de casa e horário."
        }
      />

      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {loading || !totals ? (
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
              label="Churn do mês"
              value={formatPct(totals.churnPct)}
              hint={`Benchmark do setor: ${formatPct(totals.benchmarkChurnPct)}`}
              icon={<Activity size={15} className="text-ink-500" aria-hidden="true" />}
            />
            <StatCard
              label="Benchmark do setor"
              value={formatPct(totals.benchmarkChurnPct)}
              hint="Referência para operações do mesmo porte"
              icon={<Target size={15} className="text-ink-500" aria-hidden="true" />}
            />
            <StatCard
              label="Ocupação média"
              value={formatPct(totals.avgOccupancyPct)}
              hint="Média das turmas ativas"
              icon={<Gauge size={15} className="text-ink-500" aria-hidden="true" />}
            />
            <StatCard
              label="Vagas ociosas"
              value={
                <>
                  {formatNumber(totals.emptySeats)}
                  <span className="ml-1.5 text-[12px] font-medium text-ink-500">assentos</span>
                </>
              }
              hint="Espaço vago nas turmas hoje"
              icon={<Users size={15} className="text-ink-500" aria-hidden="true" />}
            />
          </>
        )}
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section className="card">
          <div className="flex items-start justify-between gap-3 px-4 pb-1 pt-4">
            <div>
              <h2 className="font-display text-[17px] font-medium leading-tight text-ink-900">
                Churn — últimos 6 meses
              </h2>
              <p className="mt-1 text-[10.5px] text-ink-500">Evolução mensal contra o benchmark</p>
            </div>
            {totals ? (
              <span className="border border-ink-200 bg-ink-50 px-1.5 py-1 font-mono text-[10px] font-medium text-ink-700 tabular-nums">
                {formatPct(totals.churnPct)}
              </span>
            ) : null}
          </div>
          <div className="px-2 pb-3 pt-1">
            {loading ? (
              <div className="skeleton mx-2 h-[210px]" />
            ) : data && data.churnSeries.length > 0 ? (
              <ChurnChart
                series={data.churnSeries}
                benchmark={totals?.benchmarkChurnPct ?? 0}
                variant="area"
                height={210}
              />
            ) : (
              <EmptyState
                compact
                icon={<Activity size={16} aria-hidden="true" />}
                title="Sem série de churn"
                description="A série aparece depois da primeira importação com histórico."
              />
            )}
          </div>
        </section>

        <section className="card">
          <div className="border-b border-ink-100 px-4 py-3">
            <h2 className="font-display text-[17px] font-medium leading-tight text-ink-900">
              Churn por modalidade
            </h2>
            <p className="mt-1 text-[10.5px] text-ink-500">Acumulado em 180 dias · modalidades com 15+ alunos</p>
          </div>
          {loading ? (
            <div className="space-y-4 p-4">
              {Array.from({ length: 4 }).map((_, index) => (
                <div key={index}>
                  <div className="skeleton h-2.5 w-28" />
                  <div className="skeleton mt-2 h-1.5 w-full" />
                </div>
              ))}
            </div>
          ) : data && data.byModality.length > 0 ? (
            <div className="space-y-3.5 p-4">
              {[...data.byModality]
                .sort((a, b) => b.churnPct - a.churnPct)
                .slice(0, 6)
                .map((item) => {
                  const max = Math.max(...data.byModality.map((entry) => entry.churnPct), 1);
                  return (
                    <div key={item.label}>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-[11.5px] font-medium text-ink-800">
                          {item.label}
                        </span>
                        <span className="shrink-0 text-[10.5px] text-ink-500 tabular-nums">
                          {formatPct(item.churnPct)}
                          <span className="ml-1.5 text-ink-500">
                            {formatNumber(item.students)} alunos
                          </span>
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ink-100">
                        <div
                          className="h-full rounded-full bg-danger-500/80"
                          style={{ width: `${Math.min(100, (item.churnPct / max) * 100)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
            </div>
          ) : (
            <EmptyState
              compact
              icon={<Activity size={16} aria-hidden="true" />}
              title="Sem dados por modalidade"
              description="As turmas ainda não têm histórico suficiente."
            />
          )}
        </section>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[380px_minmax(0,1fr)]">
        <section className="card">
          <div className="border-b border-ink-100 px-4 py-3">
            <h2 className="font-display text-[17px] font-medium leading-tight text-ink-900">
              Churn por tempo de casa
            </h2>
            <p className="mt-1 text-[10.5px] text-ink-500">
              Churn acumulado por faixa de tempo de casa
            </p>
          </div>
          {loading ? (
            <div className="space-y-4 p-4">
              {Array.from({ length: 4 }).map((_, index) => (
                <div key={index}>
                  <div className="skeleton h-2.5 w-24" />
                  <div className="skeleton mt-2 h-1.5 w-full" />
                </div>
              ))}
            </div>
          ) : data && data.byTenure.length > 0 ? (
            <div className="space-y-3.5 p-4">
              {data.byTenure.map((item) => {
                const max = Math.max(...data.byTenure.map((entry) => entry.churnPct), 1);
                return (
                  <div key={item.label}>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[11.5px] font-medium text-ink-800">{item.label}</span>
                      <span className="text-[10.5px] text-ink-500 tabular-nums">
                        {formatPct(item.churnPct)}
                        <span className="ml-1.5 text-ink-500">{formatNumber(item.students)}</span>
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ink-100">
                      <div
                        className="h-full rounded-full bg-danger-500/70"
                        style={{ width: `${Math.min(100, (item.churnPct / max) * 100)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <EmptyState
              compact
              icon={<Activity size={16} aria-hidden="true" />}
              title="Sem dados por tempo de casa"
              description="A base precisa de matrículas com data de entrada."
            />
          )}
        </section>

        <section className="card">
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-ink-100 px-4 py-3">
            <div>
              <h2 className="font-display text-[17px] font-medium leading-tight text-ink-900">
                Ocupação por dia e horário
              </h2>
              <p className="mt-1 text-[10.5px] text-ink-500">
                Intensidade de maré = turma mais cheia
              </p>
            </div>
            {data && data.bySlot.length > 0 ? (
              <div className="flex items-center gap-1.5 text-[9px] text-ink-500">
                <span className="h-1.5 w-1.5 rounded-full bg-danger-500" aria-hidden="true" />
                aluno em risco alto
              </div>
            ) : null}
          </div>

          {loading ? (
            <div className="p-4">
              <div className="skeleton h-[180px] w-full" />
            </div>
          ) : data && data.bySlot.length > 0 && heatmap.hours.length > 0 ? (
            <div className="p-4">
              <div className="overflow-x-auto">
                <div
                  className="min-w-[440px]"
                  style={{
                    display: "grid",
                    gridTemplateColumns: `40px repeat(${heatmap.hours.length}, minmax(0, 1fr))`,
                    gap: 4,
                  }}
                >
                  <span />
                  {heatmap.hours.map((hour) => (
                    <span
                      key={hour}
                      className="text-center text-[9px] font-medium text-ink-500 tabular-nums"
                    >
                      {hour}h
                    </span>
                  ))}
                  {heatmap.weekdays.map((weekday) => (
                    <div key={weekday} className="contents">
                      <span className="flex items-center text-[9.5px] font-medium text-ink-500">
                        {WEEKDAYS[weekday] ?? weekday}
                      </span>
                      {heatmap.hours.map((hour) => {
                        const slot = heatmap.cells.get(`${weekday}-${hour}`);
                        if (!slot) {
                          return (
                            <div
                              key={`${weekday}-${hour}`}
                              className="h-7 rounded-[3px] border border-dashed border-ink-100 bg-white"
                              aria-hidden="true"
                            />
                          );
                        }
                        const text = slot.occupancyPct >= 70 ? "text-white" : "text-ink-700";
                        return (
                          <div
                            key={`${weekday}-${hour}`}
                            title={`${slot.label} · ${formatNumber(slot.enrolled)}/${formatNumber(
                              slot.capacity,
                            )} alunos (${formatPct(slot.occupancyPct)}) · ${formatNumber(
                              slot.highRisk,
                            )} em risco alto`}
                            className={cn(
                              "relative flex h-7 items-center justify-center rounded-[3px] text-[9px] font-semibold tabular-nums",
                              text,
                            )}
                            style={{ backgroundColor: heatColor(slot.occupancyPct) }}
                          >
                            {Math.round(slot.occupancyPct)}
                            {slot.highRisk > 0 ? (
                              <span
                                className="absolute right-1 top-1 h-1 w-1 rounded-full bg-danger-500 ring-1 ring-white/70"
                                aria-hidden="true"
                              />
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2 text-[9px] text-ink-500">
                <span>vazio</span>
                {HEAT_SCALE.map((color, index) => (
                  <span
                    key={color}
                    className="h-2.5 w-4 rounded-[1px] border border-black/5"
                    style={{ backgroundColor: color }}
                    title={
                      index === 0
                        ? "Sem turma"
                        : index === HEAT_SCALE.length - 1
                          ? "Lotado"
                          : `${index * 20}% de ocupação`
                    }
                  />
                ))}
                <span>lotado</span>
                <span className="ml-auto tabular-nums">
                  {formatNumber(data.bySlot.length)} faixas de horário
                </span>
              </div>
            </div>
          ) : (
            <EmptyState
              compact
              icon={<Gauge size={16} aria-hidden="true" />}
              title="Sem mapa de horários"
              description="Importe turmas com dia, horário e capacidade para ver a grade."
            />
          )}
        </section>
      </div>

      <section className="card mt-4 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-100 px-4 py-3">
          <div>
            <h2 className="font-display text-[17px] font-medium leading-tight text-ink-900">Turmas</h2>
            <p className="mt-1 text-[10.5px] text-ink-500">
              Ocupação e concentração de risco por turma
            </p>
          </div>
          <span className="text-[10.5px] text-ink-500 tabular-nums">
            {data ? `${formatNumber(data.classes.length)} turmas` : "—"}
          </span>
        </div>

        {loading ? (
          <div className="space-y-3 p-4">
            {Array.from({ length: 5 }).map((_, index) => (
              <div key={index} className="flex items-center gap-4">
                <div className="skeleton h-3 w-40" />
                <div className="skeleton h-3 w-24" />
                <div className="skeleton ml-auto h-3 w-20" />
              </div>
            ))}
          </div>
        ) : data && data.classes.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="table-farol min-w-[760px]">
              <thead>
                <tr>
                  <th className="!pl-4">Turma</th>
                  <th>Horário</th>
                  <th>Instrutor</th>
                  <th>Ocupação</th>
                  <th className="!pr-4 text-right">Alto risco</th>
                </tr>
              </thead>
              <tbody>
                {[...data.classes]
                  .sort((a, b) => b.highRisk - a.highRisk || b.churnPct - a.churnPct)
                  .map((item) => (
                    <tr key={item.id}>
                      <td className="!pl-4">
                        <p className="text-[12px] font-medium text-ink-900">{item.name}</p>
                        <p className="font-mono text-[9px] uppercase tracking-[0.05em] text-ink-500">
                          {item.modality}
                        </p>
                      </td>
                      <td className="text-[11px] text-ink-600">
                        {item.weekdayLabel} · {item.startTime}
                      </td>
                      <td className="text-[11px] text-ink-600">{item.instructor}</td>
                      <td>
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-24 overflow-hidden rounded-full bg-ink-100">
                            <div
                              className={cn(
                                "h-full rounded-full",
                                item.occupancyPct >= 85 ? "bg-brand-600" : "bg-brand-400",
                              )}
                              style={{ width: `${Math.min(100, item.occupancyPct)}%` }}
                            />
                          </div>
                          <span className="text-[10.5px] text-ink-600 tabular-nums">
                            {formatPct(item.occupancyPct, 0)}
                          </span>
                          <span className="text-[10px] text-ink-500 tabular-nums">
                            {formatNumber(item.enrolled)}/{formatNumber(item.capacity)}
                          </span>
                        </div>
                      </td>
                      <td className="!pr-4 text-right">
                        {item.highRisk > 0 ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-danger-700 tabular-nums">
                            {formatNumber(item.highRisk)} {item.highRisk === 1 ? "aluno" : "alunos"}
                          </span>
                        ) : (
                          <span className="text-[11px] text-ink-500">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            compact
            icon={<Users size={16} aria-hidden="true" />}
            title="Nenhuma turma ativa"
            description="As turmas aparecem depois da primeira importação com horários."
          />
        )}
      </section>

    </div>
  );
}
