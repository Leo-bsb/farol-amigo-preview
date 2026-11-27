import { formatNumber } from "@/lib/format";

export interface TooltipEntry {
  name?: string | number;
  value?: number | string | Array<number | string>;
  color?: string;
  dataKey?: string | number;
}

interface ChartTooltipProps {
  active?: boolean;
  payload?: TooltipEntry[];
  label?: string | number;
  suffix?: string;
  digits?: number;
}

/** Tooltip em papel: borda hairline, sem sombra pesada. */
export function ChartTooltip({ active, payload, label, suffix = "", digits = 0 }: ChartTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div className="min-w-[132px] border border-ink-100 bg-[#FFFDF8] px-2.5 py-2 shadow-card">
      {label !== undefined ? (
        <p className="mb-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-ink-500">
          {label}
        </p>
      ) : null}
      <div className="space-y-1">
        {payload.map((entry, index) => {
          const raw = Array.isArray(entry.value) ? entry.value[0] : entry.value;
          const numeric = typeof raw === "number" ? raw : Number(raw);
          const display = Number.isNaN(numeric) ? "—" : formatNumber(numeric, digits);
          return (
            <div key={`${String(entry.dataKey)}-${index}`} className="flex items-center gap-2">
              <span
                className="h-[5px] w-[5px] shrink-0 rounded-[1px]"
                style={{ backgroundColor: entry.color ?? "#4c6669" }}
                aria-hidden="true"
              />
              <span className="flex-1 text-[11px] text-ink-500">{entry.name ?? "Valor"}</span>
              <span className="font-mono text-[10.5px] font-medium text-ink-900 tabular-nums">
                {display}
                {suffix}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
