import { cn } from "@/lib/cn";
import { formatNumber } from "@/lib/format";

interface AttendanceSparkProps {
  series: { weekLabel: string; visits: number; baseline: number }[];
  className?: string;
  barClassName?: string;
}

export function AttendanceSpark({ series, className, barClassName }: AttendanceSparkProps) {
  if (series.length === 0) {
    return <div className={cn("h-9 rounded-[2px] bg-ink-50", className)} aria-hidden="true" />;
  }

  const max = Math.max(1, ...series.map((point) => Math.max(point.visits, point.baseline))) * 1.15;
  const baseline = series[0]?.baseline ?? 0;
  const last = series[series.length - 1];

  return (
    <div
      className={cn("relative flex h-9 items-end gap-[3px]", className)}
      role="img"
      aria-label={`Frequência das últimas ${series.length} semanas. Última semana: ${last?.visits ?? 0} visitas.`}
    >
      <div
        className="pointer-events-none absolute inset-x-0 border-t border-dashed border-ink-300"
        style={{ bottom: `${(baseline / max) * 100}%` }}
        aria-hidden="true"
      />
      {series.map((point) => (
        <div
          key={point.weekLabel}
          title={`${point.weekLabel}: ${formatNumber(point.visits)} ${point.visits === 1 ? "visita" : "visitas"} · média ${formatNumber(point.baseline)}`}
          className="group relative flex flex-1 items-end"
          style={{ height: "100%" }}
        >
          <div
            className={cn(
              "w-full rounded-[1px] transition-colors",
              point.visits >= point.baseline ? "bg-brand-600" : "bg-ink-200",
              barClassName,
            )}
            style={{ height: `${Math.max(6, (point.visits / max) * 100)}%` }}
          />
        </div>
      ))}
    </div>
  );
}
