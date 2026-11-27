import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ActionKind, ActionOutcome } from "@shared/contracts";
import {
  CircleAlert,
  LoaderCircle,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  PhoneOff,
  RotateCcw,
  X,
} from "lucide-react";
import { errorMessage } from "@/lib/api";
import { cn } from "@/lib/cn";

interface ActionSheetProps {
  open: boolean;
  studentName: string;
  onClose: () => void;
  onSubmit: (outcome: ActionOutcome, note: string, kind: ActionKind) => Promise<void>;
}

const CHANNELS: { kind: ActionKind; label: string; icon: typeof Phone }[] = [
  { kind: "call", label: "Ligação", icon: Phone },
  { kind: "whatsapp", label: "WhatsApp", icon: MessageCircle },
  { kind: "email", label: "E-mail", icon: Mail },
  { kind: "visit", label: "Visita", icon: MapPin },
];

const OPTIONS: {
  outcome: ActionOutcome;
  label: string;
  hint: string;
  icon: typeof Phone;
}[] = [
  { outcome: "reached", label: "Falou com o aluno", hint: "Conversa aconteceu", icon: Phone },
  { outcome: "returned", label: "Vai voltar", hint: "Aluno recuperado", icon: RotateCcw },
  { outcome: "refused", label: "Recusou", hint: "Não quer continuar", icon: X },
  { outcome: "no_answer", label: "Sem resposta", hint: "Não atendeu", icon: PhoneOff },
];

export function ActionSheet({ open, studentName, onClose, onSubmit }: ActionSheetProps) {
  const [kind, setKind] = useState<ActionKind>("call");
  const [outcome, setOutcome] = useState<ActionOutcome | null>(null);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const firstRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setKind("call");
    setOutcome(null);
    setNote("");
    setError(null);
    setSubmitting(false);
    const timer = window.setTimeout(() => firstRef.current?.focus(), 40);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !submitting) {
        event.stopPropagation();
        onClose();
      }
      if (event.key === "Tab" && panelRef.current) {
        const focusable = panelRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), textarea, [href], input, [tabindex]:not([tabindex="-1"])',
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose, submitting]);

  if (!open) return null;

  async function handleSubmit() {
    if (!outcome || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit(outcome, note.trim(), kind);
    } catch (cause) {
      setError(errorMessage(cause));
      setSubmitting(false);
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4">
      <div
        className="animate-fade absolute inset-0 bg-ink-950/45"
        onClick={() => {
          if (!submitting) onClose();
        }}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="action-sheet-title"
        className="animate-rise relative w-full max-w-[430px] overflow-hidden rounded-card border border-ink-100 bg-[#FFFDF8] shadow-pop"
      >
        <div className="flex items-start justify-between gap-4 border-b border-ink-100 p-5 pb-4">
          <div>
            <p className="font-mono text-[8.5px] uppercase tracking-[0.16em] text-beam-700">
              Registro de contato
            </p>
            <h2
              id="action-sheet-title"
              className="mt-1.5 font-display text-[24px] font-medium leading-none text-ink-900"
            >
              Registrar ação
            </h2>
            <p className="mt-1.5 text-[12px] text-ink-500">
              {studentName} · retenção
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-ink-500 transition-colors hover:bg-ink-50 hover:text-ink-700"
            aria-label="Fechar registro de ação"
            disabled={submitting}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="p-5">
          <p className="label">Canal do contato</p>
          <div className="grid grid-cols-4 gap-1.5">
            {CHANNELS.map((channel) => {
              const Icon = channel.icon;
              const selected = kind === channel.kind;
              return (
                <button
                  key={channel.kind}
                  type="button"
                  onClick={() => setKind(channel.kind)}
                  aria-pressed={selected}
                  className={cn(
                    "flex flex-col items-center gap-1 border px-1 py-2 transition-colors",
                    selected
                      ? "border-brand-500 bg-brand-50/70 text-brand-800"
                      : "border-ink-100 bg-[#FFFDF8] text-ink-500 hover:border-ink-200 hover:bg-ink-50/60",
                  )}
                >
                  <Icon size={14} aria-hidden="true" />
                  <span className="text-[10px] font-medium">{channel.label}</span>
                </button>
              );
            })}
          </div>

          <p className="label mt-4">O que aconteceu?</p>
          <div className="grid grid-cols-2 gap-2">
            {OPTIONS.map((option, index) => {
              const Icon = option.icon;
              const selected = outcome === option.outcome;
              return (
                <button
                  key={option.outcome}
                  ref={index === 0 ? firstRef : undefined}
                  type="button"
                  onClick={() => setOutcome(option.outcome)}
                  aria-pressed={selected}
                  className={cn(
                    "flex flex-col items-start gap-1 border p-3 text-left transition-colors",
                    selected
                      ? "border-brand-500 bg-brand-50/70"
                      : "border-ink-100 bg-[#FFFDF8] hover:border-ink-200 hover:bg-ink-50/60",
                  )}
                >
                  <Icon
                    size={15}
                    className={selected ? "text-brand-700" : "text-ink-500"}
                    aria-hidden="true"
                  />
                  <span className="text-[12px] font-semibold text-ink-900">{option.label}</span>
                  <span className="text-[10.5px] text-ink-500">{option.hint}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-4">
            <label htmlFor="action-note" className="label">
              Anotação <span className="font-normal normal-case tracking-normal text-ink-500">opcional</span>
            </label>
            <textarea
              id="action-note"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              className="textarea"
              placeholder="O que ficou combinado? Ex.: volta na terça, pediu desconto."
              rows={2}
            />
          </div>

          {error ? (
            <p className="mt-3 flex items-start gap-1.5 text-[11.5px] text-danger-700" role="alert">
              <CircleAlert size={13} className="mt-px shrink-0" aria-hidden="true" />
              {error}
            </p>
          ) : null}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-ink-100 bg-ink-50/60 px-5 py-3.5">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} disabled={submitting}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => void handleSubmit()}
            disabled={!outcome || submitting}
          >
            {submitting ? <LoaderCircle size={14} className="animate-spin" aria-hidden="true" /> : null}
            {submitting ? "Registrando…" : "Registrar"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
