import type { TimelineEvent } from "@shared/contracts";
import {
  CalendarClock,
  ClipboardCheck,
  CreditCard,
  LogIn,
  Phone,
  UserMinus,
  UserPlus,
} from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { formatDateShort, relativeTime } from "@/lib/format";

const ICON: Record<TimelineEvent["type"], ReactNode> = {
  visit: <LogIn size={12} aria-hidden="true" />,
  payment: <CreditCard size={12} aria-hidden="true" />,
  assessment: <ClipboardCheck size={12} aria-hidden="true" />,
  schedule: <CalendarClock size={12} aria-hidden="true" />,
  action: <Phone size={12} aria-hidden="true" />,
  enrollment: <UserPlus size={12} aria-hidden="true" />,
  churn: <UserMinus size={12} aria-hidden="true" />,
};

const TONE: Record<TimelineEvent["tone"], string> = {
  neutral: "border-ink-200 bg-[#FFFDF8] text-ink-500",
  positive: "border-ok-500/30 bg-ok-50 text-ok-700",
  warning: "border-warn-500/30 bg-warn-50 text-warn-700",
  danger: "border-danger-500/30 bg-danger-50 text-danger-700",
};

interface TimelineProps {
  events: TimelineEvent[];
  className?: string;
}

export function Timeline({ events, className }: TimelineProps) {
  if (events.length === 0) {
    return <p className="py-4 text-[12.5px] text-ink-500">Nenhum evento registrado ainda.</p>;
  }

  return (
    <ol className={cn("relative", className)}>
      {events.map((event, index) => {
        const relative = relativeTime(event.date);
        const absolute = formatDateShort(event.date);
        return (
          <li key={event.id} className="relative flex gap-3 pb-5 last:pb-0">
            {index < events.length - 1 ? (
              <span
                className="absolute bottom-0 left-[12px] top-7 w-px bg-ink-100"
                aria-hidden="true"
              />
            ) : null}
            <span
              className={cn(
                "relative z-[1] mt-0.5 flex h-[25px] w-[25px] shrink-0 items-center justify-center rounded-[4px] border",
                TONE[event.tone],
              )}
            >
              {ICON[event.type]}
            </span>
            <div className="min-w-0 flex-1 pt-0.5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <p className="text-[12.5px] font-medium leading-snug text-ink-900">{event.title}</p>
                <span
                  className="shrink-0 font-mono text-[9px] uppercase tracking-[0.06em] text-ink-500 tabular-nums"
                  title={absolute}
                >
                  {relative}
                </span>
              </div>
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-ink-500">{event.detail}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
