import type { QueueItem } from "@shared/contracts";
import { CalendarDays, ChevronRight, RotateCcw } from "lucide-react";
import { OutreachBrief } from "@/components/OutreachBrief";
import { RiskBadge } from "@/components/RiskBadge";
import { ScoreRing } from "@/components/ScoreRing";
import { formatBRL, formatNumber } from "@/lib/format";
import { nicheOf } from "@/lib/niche";
import { followUpLabel, needsFollowUp } from "@/lib/outreach";

interface OutreachCardProps {
  item: QueueItem;
  index: number;
  onOpen: () => void;
  onRegisterWhatsApp: () => void;
  registering?: boolean;
}

export function OutreachCard({
  item,
  index,
  onOpen,
  onRegisterWhatsApp,
  registering,
}: OutreachCardProps) {
  const niche = nicheOf(item.niche);
  return (
    <article className="border border-ink-100 bg-[#FFFDF8] p-4">
      <header className="flex items-start gap-3">
        <span className="w-5 shrink-0 pt-1.5 font-mono text-[9.5px] text-ink-500 tabular-nums" aria-hidden="true">
          {String(index + 1).padStart(2, "0")}
        </span>
        <ScoreRing score={item.riskScore} band={item.riskBand} size={32} className="mt-0.5" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <button
              type="button"
              onClick={onOpen}
              className="max-w-full truncate text-left text-[15px] font-semibold leading-tight tracking-[-0.01em] text-ink-900 hover:text-brand-700"
            >
              {item.name}
            </button>
            <RiskBadge band={item.riskBand} />
            {needsFollowUp(item) ? (
              <span
                className="inline-flex items-center gap-1 border border-warn-500/30 bg-warn-50 px-1.5 py-[2px] font-mono text-[8.5px] uppercase tracking-[0.1em] text-warn-700"
                title={followUpLabel(item)}
              >
                <RotateCcw size={9} aria-hidden="true" />
                Retomar
              </span>
            ) : null}
          </div>
          <p className="mt-1 truncate text-[11.5px] text-ink-500">
            {item.planName} · {formatBRL(item.planValueCents)}/mês
            {item.className ? ` · ${item.className}` : ""}
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] text-ink-500">
            <span className="inline-flex items-center gap-1">
              <CalendarDays size={10} aria-hidden="true" />
              {item.classSchedule ?? "sem turma fixa"}
            </span>
            <span className="text-ink-300" aria-hidden="true">·</span>
            <span>{formatNumber(item.attendance30d)} {niche.vocabulary.attendancePlural} em 30d</span>
          </p>
        </div>
        <div className="shrink-0 text-right">
          <div className="font-display text-[17px] font-medium leading-none text-beam-700 tabular-nums">
            {formatBRL(item.valueAtRiskCents)}
          </div>
          <div className="mt-1.5 font-mono text-[8px] uppercase tracking-[0.12em] text-ink-500">
            em risco
          </div>
        </div>
      </header>

      <p className="mt-2.5 flex items-center gap-1.5 text-[11.5px] leading-snug text-ink-600">
        <span className="font-medium text-ink-800">{item.topReason.label}</span>
        {item.topReason.code !== "recency" ? (
          <>
            <span className="text-ink-300" aria-hidden="true">·</span>
            <span className="truncate">{item.topReason.detail}</span>
          </>
        ) : null}
      </p>

      <div className="mt-3 border-t border-ink-100 pt-3">
        <OutreachBrief
          plan={item.outreach}
          onRegisterWhatsApp={onRegisterWhatsApp}
          registering={registering}
        />
      </div>

      <button
        type="button"
        onClick={onOpen}
        className="mt-3 inline-flex items-center gap-1 font-mono text-[9px] uppercase tracking-[0.1em] text-ink-500 transition-colors hover:text-ink-900"
      >
        Ver ficha completa
        <ChevronRight size={10} aria-hidden="true" />
      </button>
    </article>
  );
}
