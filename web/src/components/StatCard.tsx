import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { cn } from "@/lib/cn";

export interface StatDelta {
  value: string;
  direction: "up" | "down" | "flat";
  /** true = movimento bom para o negócio (churn caindo, recuperação subindo). */
  good?: boolean;
}

interface StatCardProps {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  delta?: StatDelta;
  footer?: ReactNode;
  className?: string;
}

export function StatCard({ label, value, hint, icon, delta, footer, className }: StatCardProps) {
  const deltaTone =
    delta === undefined
      ? ""
      : delta.good === undefined
        ? "border-ink-200 bg-transparent text-ink-600"
        : delta.good
          ? "border-ok-500/25 bg-ok-50 text-ok-700"
          : "border-danger-500/25 bg-danger-50 text-danger-700";

  const DeltaIcon =
    delta?.direction === "up" ? ArrowUpRight : delta?.direction === "down" ? ArrowDownRight : Minus;

  return (
    <div className={cn("card flex flex-col p-5", className)}>
      <div className="flex items-start justify-between gap-3">
        <span className="font-mono text-[9.5px] uppercase leading-relaxed tracking-[0.16em] text-ink-500">
          {label}
        </span>
        {icon ? <span className="text-ink-300">{icon}</span> : null}
      </div>

      <div className="mt-4 flex flex-wrap items-baseline gap-x-2.5 gap-y-1.5">
        <span className="font-display text-[34px] font-medium leading-none tracking-[-0.03em] text-ink-900 tabular-nums">
          {value}
        </span>
        {delta ? (
          <span
            className={cn(
              "inline-flex items-center gap-0.5 border px-1.5 py-[3px] font-mono text-[9px] tracking-[0.02em] tabular-nums",
              deltaTone,
            )}
          >
            <DeltaIcon size={10} aria-hidden="true" />
            {delta.value}
          </span>
        ) : null}
      </div>

      {hint ? (
        <div className="mt-2.5 text-[11.5px] leading-relaxed text-ink-500">{hint}</div>
      ) : null}

      {footer ? (
        <div className="mt-4 border-t border-ink-100 pt-3">{footer}</div>
      ) : null}
    </div>
  );
}
