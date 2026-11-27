import { cn } from "@/lib/cn";

export interface SegmentOption {
  value: string;
  label: string;
  count?: number;
}

interface SegmentedControlProps {
  options: SegmentOption[];
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
  className?: string;
  size?: "sm" | "md";
}

export function SegmentedControl({
  options,
  value,
  onChange,
  ariaLabel,
  className,
  size = "sm",
}: SegmentedControlProps) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn(
        "inline-flex items-center gap-0.5 border border-ink-100 bg-ink-100/50 p-0.5",
        className,
      )}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={cn(
              "inline-flex items-center gap-1.5 font-mono uppercase tracking-[0.06em] transition-colors",
              size === "sm" ? "h-6 px-2 text-[9.5px]" : "h-7 px-2.5 text-[10px]",
              active
                ? "bg-[#FFFDF8] text-ink-900 shadow-[0_1px_0_rgba(16,27,29,0.04)]"
                : "text-ink-500 hover:text-ink-800",
            )}
          >
            {option.label}
            {option.count !== undefined ? (
              <span
                className={cn(
                  "text-[9px] tracking-normal tabular-nums",
                  active ? "text-ink-500" : "text-ink-500",
                )}
              >
                {option.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
