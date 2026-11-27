import { useState } from "react";
import type { ActionOutcome, QueueItem } from "@shared/contracts";
import {
  CalendarDays,
  Check,
  ChevronDown,
  Copy,
  LoaderCircle,
  Phone,
  PhoneOff,
  RotateCcw,
} from "lucide-react";
import { RiskBadge } from "@/components/RiskBadge";
import { ScoreRing } from "@/components/ScoreRing";
import { WhatsAppButton } from "@/components/WhatsAppButton";
import { cn } from "@/lib/cn";
import { formatBRL, formatNumber, relativeTime } from "@/lib/format";
import { nicheOf } from "@/lib/niche";
import { followUpLabel, needsFollowUp } from "@/lib/outreach";

interface QueueRowProps {
  item: QueueItem;
  index?: number;
  focused?: boolean;
  busy?: boolean;
  onOpen: () => void;
  onAction: (outcome: ActionOutcome) => void;
  onRegister: () => void;
}

export function QueueRow({
  item,
  index = 0,
  focused,
  busy,
  onOpen,
  onAction,
  onRegister,
}: QueueRowProps) {
  const [scriptOpen, setScriptOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const niche = nicheOf(item.niche);
  const returned = item.lastAction?.outcome === "returned";

  async function copyScript() {
    try {
      await navigator.clipboard.writeText(item.script);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div
      id={`queue-${item.id}`}
      data-focused={focused ? "true" : undefined}
      className={cn(
        "relative px-4 py-4 transition-colors sm:px-5",
        focused ? "bg-[#FFFDF8] ring-1 ring-inset ring-brand-300/60" : "hover:bg-ink-50/60",
      )}
    >
      {focused ? (
        <span
          className="absolute bottom-3 left-0 top-3 w-[2px] bg-brand-500"
          aria-hidden="true"
        />
      ) : null}

      <div className="flex items-start gap-3">
        <span
          className="w-5 shrink-0 pt-1.5 font-mono text-[9.5px] text-ink-500 tabular-nums"
          aria-hidden="true"
        >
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
            {returned ? (
              <span className="inline-flex items-center gap-1 border border-ok-500/30 bg-ok-50 px-1.5 py-[2px] font-mono text-[8.5px] uppercase tracking-[0.1em] text-ok-700">
                <Check size={9} aria-hidden="true" />
                Retornou
              </span>
            ) : null}
            {!returned && needsFollowUp(item) ? (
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
            {item.classSchedule ? ` · ${item.classSchedule}` : ""}
          </p>

          <p className="mt-1.5 flex items-baseline gap-1.5 text-[12.5px] leading-snug text-ink-600">
            <span className="font-medium text-ink-800">{item.topReason.label}</span>
            {item.topReason.code !== "recency" ? (
              <>
                <span className="text-ink-300" aria-hidden="true">
                  ·
                </span>
                <span className="truncate">{item.topReason.detail}</span>
              </>
            ) : null}
          </p>
        </div>

        <div className="shrink-0 pl-1 text-right">
          <div className="font-display text-[17px] font-medium leading-none text-beam-700 tabular-nums">
            {formatBRL(item.valueAtRiskCents)}
          </div>
          <div className="mt-1.5 font-mono text-[8px] uppercase tracking-[0.12em] text-ink-500">
            em risco
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 pl-[76px]">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10.5px] text-ink-500">
          <span className="inline-flex items-center gap-1">
            <CalendarDays size={11} className="text-ink-500" aria-hidden="true" />
            {item.daysSinceLastVisit === null
              ? "Sem visita registrada"
              : `há ${formatNumber(item.daysSinceLastVisit)} dias sem aparecer`}
          </span>
          <span className="text-ink-300" aria-hidden="true">
            ·
          </span>
          <span>
            {formatNumber(item.attendance30d)}{" "}
            {item.attendance30d === 1
              ? niche.vocabulary.attendance
              : niche.vocabulary.attendancePlural}{" "}
            em 30d
          </span>
          {item.lastAction ? (
            <>
              <span className="text-ink-300" aria-hidden="true">
                ·
              </span>
              <span className="text-ink-500">
                última ação {relativeTime(item.lastAction.createdAt)}
              </span>
            </>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setScriptOpen((value) => !value)}
            aria-expanded={scriptOpen}
            className="inline-flex h-7 items-center gap-1 px-1.5 font-mono text-[9px] uppercase tracking-[0.08em] text-ink-500 transition-colors hover:text-ink-900"
          >
            {scriptOpen ? "Fechar roteiro" : "Ver roteiro"}
            <ChevronDown
              size={11}
              className={cn("transition-transform", scriptOpen && "rotate-180")}
              aria-hidden="true"
            />
          </button>

          <WhatsAppButton url={item.outreach.whatsappUrl} label="WhatsApp" size="xs" />

          <div
            className="inline-flex overflow-hidden border border-ink-200 bg-[#FFFDF8]"
            role="group"
            aria-label={`Ações rápidas para ${item.name}`}
          >
            <button
              type="button"
              onClick={() => onAction("reached")}
              disabled={busy}
              className="inline-flex h-7 items-center gap-1 px-2 text-[10px] font-medium text-ink-600 transition-colors hover:bg-ink-50 hover:text-ink-900 disabled:opacity-50"
              title="Registrar: falou com o aluno"
            >
              <Phone size={10} aria-hidden="true" />
              Ligou
            </button>
            <button
              type="button"
              onClick={() => onAction("returned")}
              disabled={busy}
              className="inline-flex h-7 items-center gap-1 border-l border-ink-200 px-2 text-[10px] font-medium text-ink-600 transition-colors hover:bg-ok-50 hover:text-ok-700 disabled:opacity-50"
              title="Registrar: aluno vai voltar"
            >
              <RotateCcw size={10} aria-hidden="true" />
              Retornou
            </button>
            <button
              type="button"
              onClick={() => onAction("no_answer")}
              disabled={busy}
              className="inline-flex h-7 items-center gap-1 border-l border-ink-200 px-2 text-[10px] font-medium text-ink-600 transition-colors hover:bg-ink-50 hover:text-ink-900 disabled:opacity-50"
              title="Registrar: sem resposta"
            >
              <PhoneOff size={10} aria-hidden="true" />
              Sem resposta
            </button>
          </div>

          <button
            type="button"
            onClick={onRegister}
            disabled={busy}
            className="btn btn-primary btn-xs"
            aria-label={`Registrar ação para ${item.name}`}
          >
            {busy ? <LoaderCircle size={11} className="animate-spin" aria-hidden="true" /> : null}
            Registrar
          </button>
        </div>
      </div>

      {scriptOpen ? (
        <div className="animate-rise ml-0 mt-3 border border-ink-100 bg-ink-50 px-4 py-3 sm:ml-[76px]">
          <div className="flex items-center justify-between gap-3">
            <span className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-ink-500">
              Roteiro de ligação
            </span>
            <button
              type="button"
              onClick={() => void copyScript()}
              className="inline-flex items-center gap-1 px-1 py-0.5 font-mono text-[9px] uppercase tracking-[0.08em] text-brand-700 transition-colors hover:text-brand-900"
              aria-label="Copiar roteiro de ligação"
            >
              {copied ? <Check size={10} aria-hidden="true" /> : <Copy size={10} aria-hidden="true" />}
              {copied ? "Copiado" : "Copiar"}
            </button>
          </div>
          <p className="mt-2 font-display text-[13.5px] italic leading-relaxed text-ink-700">
            {item.script}
          </p>

          <div className="mt-3 border-t border-ink-100 pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-brand-700">
                Mensagem pronta para WhatsApp
              </span>
              <WhatsAppButton
                url={item.outreach.whatsappUrl}
                label="Abrir WhatsApp"
                size="xs"
              />
            </div>
            <p className="mt-1.5 text-[12px] leading-relaxed text-ink-700">
              {item.outreach.whatsappMessage}
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
