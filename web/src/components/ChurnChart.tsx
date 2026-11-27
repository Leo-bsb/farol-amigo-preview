import { useId } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { ChurnPoint } from "@shared/contracts";
import { ChartTooltip } from "@/components/ChartTooltip";
import { cn } from "@/lib/cn";

interface ChurnChartProps {
  series: ChurnPoint[];
  benchmark: number;
  variant?: "line" | "area";
  height?: number;
  showLegend?: boolean;
  className?: string;
}

const AXIS_TICK = {
  fontSize: 10,
  fill: "#4c6669",
  fontFamily: "JetBrains Mono, ui-monospace, monospace",
};

export function ChurnChart({
  series,
  benchmark,
  variant = "line",
  height = 168,
  showLegend = true,
  className,
}: ChurnChartProps) {
  const gradientId = `churn-${useId().replace(/:/g, "")}`;
  const data = series.map((point) => ({
    label: point.label,
    churnPct: point.churnPct,
    benchmark,
  }));

  const axis = (
    <>
      <CartesianGrid vertical={false} stroke="#e6e1d5" />
      <XAxis dataKey="label" tick={AXIS_TICK} axisLine={false} tickLine={false} dy={4} />
      <YAxis
        width={34}
        tick={AXIS_TICK}
        axisLine={false}
        tickLine={false}
        tickFormatter={(value: number) => `${value}%`}
        domain={[0, "auto"]}
      />
      <Tooltip
        content={<ChartTooltip suffix="%" digits={1} />}
        cursor={{ stroke: "#cfd8d5", strokeDasharray: "3 3" }}
      />
    </>
  );

  return (
    <div className={cn("w-full", className)}>
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          {variant === "area" ? (
            <AreaChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: -8 }}>
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#1f6256" stopOpacity={0.18} />
                  <stop offset="100%" stopColor="#1f6256" stopOpacity={0} />
                </linearGradient>
              </defs>
              {axis}
              <Area
                type="monotone"
                dataKey="churnPct"
                name="Churn"
                stroke="#1f6256"
                strokeWidth={2}
                fill={`url(#${gradientId})`}
                dot={false}
                activeDot={{ r: 3, strokeWidth: 0, fill: "#1f6256" }}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="benchmark"
                name="Setor"
                stroke="#a3b5b6"
                strokeWidth={1.5}
                strokeDasharray="4 4"
                dot={false}
                activeDot={false}
                isAnimationActive={false}
              />
            </AreaChart>
          ) : (
            <LineChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: -8 }}>
              {axis}
              <Line
                type="monotone"
                dataKey="churnPct"
                name="Churn"
                stroke="#1f6256"
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 3, strokeWidth: 0, fill: "#1f6256" }}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="benchmark"
                name="Setor"
                stroke="#a3b5b6"
                strokeWidth={1.5}
                strokeDasharray="4 4"
                dot={false}
                activeDot={false}
                isAnimationActive={false}
              />
            </LineChart>
          )}
        </ResponsiveContainer>
      </div>

      {showLegend ? (
        <div className="mt-2 flex items-center gap-4 pl-1 font-mono text-[9px] uppercase tracking-[0.1em] text-ink-500">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-[2px] w-3 rounded-full bg-brand-600" aria-hidden="true" />
            Churn
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-[2px] w-3 border-t border-dashed border-ink-300"
              aria-hidden="true"
            />
            Benchmark do setor
          </span>
        </div>
      ) : null}
    </div>
  );
}
