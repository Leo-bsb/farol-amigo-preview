import type { RiskBand } from "@shared/contracts";
import { cn } from "@/lib/cn";
import { RISK_LABEL } from "@/lib/format";

interface RiskBadgeProps {
  band: RiskBand;
  className?: string;
  size?: "sm" | "md";
  withPrefix?: boolean;
}

const STYLES: Record<RiskBand, { wrap: string; dot: string }> = {
  high: { wrap: "border-danger-500/30 bg-danger-50 text-danger-700", dot: "bg-danger-500" },
  mid: { wrap: "border-warn-500/30 bg-warn-50 text-warn-700", dot: "bg-warn-500" },
  low: { wrap: "border-ok-500/30 bg-ok-50 text-ok-700", dot: "bg-ok-500" },
};

export function RiskBadge({ band, className, size = "sm", withPrefix = false }: RiskBadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-[3px] border font-mono uppercase",
        size === "sm"
          ? "px-1.5 py-[3px] text-[9.5px] tracking-[0.1em]"
          : "px-2 py-1 text-[10px] tracking-[0.12em]",
        STYLES[band].wrap,
        className,
      )}
    >
      <span
        className={cn("h-[5px] w-[5px] rounded-[1px]", STYLES[band].dot)}
        aria-hidden="true"
      />
      {withPrefix ? "Risco " : ""}
      {RISK_LABEL[band]}
    </span>
  );
}
