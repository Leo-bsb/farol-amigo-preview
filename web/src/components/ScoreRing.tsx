import type { RiskBand } from "@shared/contracts";
import { cn } from "@/lib/cn";
import { RISK_COLOR } from "@/lib/format";

interface ScoreRingProps {
  score: number;
  band: RiskBand;
  size?: 32 | 40 | 64;
  onDark?: boolean;
  className?: string;
}

const STROKE: Record<NonNullable<ScoreRingProps["size"]>, number> = { 32: 1.5, 40: 2, 64: 3 };
const FONT: Record<NonNullable<ScoreRingProps["size"]>, string> = {
  32: "text-[10.5px]",
  40: "text-[12.5px]",
  64: "text-[19px]",
};

export function ScoreRing({ score, band, size = 40, onDark = false, className }: ScoreRingProps) {
  const safeScore = Math.max(0, Math.min(100, Math.round(score)));
  const stroke = STROKE[size];
  const radius = size / 2 - stroke / 2 - 1;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - safeScore / 100);
  const center = size / 2;

  return (
    <span
      className={cn("relative inline-flex shrink-0 items-center justify-center", className)}
      style={{ width: size, height: size }}
      role="img"
      aria-label={`Score de risco ${safeScore} de 100`}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke={onDark ? "rgba(247,243,234,0.14)" : "#e6e1d5"}
          strokeWidth={stroke}
        />
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke={RISK_COLOR[band]}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: "stroke-dashoffset 400ms ease" }}
        />
      </svg>
      <span
        className={cn(
          "absolute inset-0 flex items-center justify-center font-display font-medium tabular-nums",
          FONT[size],
          onDark ? "text-ink-50" : "text-ink-800",
        )}
      >
        {safeScore}
      </span>
    </span>
  );
}
