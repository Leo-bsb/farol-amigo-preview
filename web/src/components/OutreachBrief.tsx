import { useState } from "react";
import type { OutreachPlan, OutreachTone } from "@shared/contracts";
import {
  Check,
  Clock3,
  Copy,
  Gift,
  ListChecks,
  LoaderCircle,
  MessageCircle,
  ShieldQuestion,
  Target,
} from "lucide-react";
import { WhatsAppButton } from "@/components/WhatsAppButton";
import { cn } from "@/lib/cn";

const TONE_LABEL: Record<OutreachTone, string> = {
  urgent: "Urgente",
  warm: "Acolhedor",
  practical: "Prático",
  direct: "Direto",
};

const TONE_CLASS: Record<OutreachTone, string> = {
  urgent: "border-danger-500/25 bg-danger-50 text-danger-700",
  warm: "border-beam-500/30 bg-beam-100 text-beam-700",
  practical: "border-brand-200 bg-brand-50 text-brand-700",
  direct: "border-ink-200 bg-ink-100 text-ink-700",
};

const CHANNEL_LABEL: Record<OutreachPlan["channel"], string> = {
  whatsapp: "WhatsApp",
  ligacao: "Ligação",
  presencial: "Presencial",
};

function SectionTitle({
  icon,
  children,
}: {
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <h4 className="mb-2 flex items-center gap-1.5 font-mono text-[8.5px] uppercase tracking-[0.14em] text-ink-500">
      {icon}
      {children}
    </h4>
  );
}

export function OutreachBrief({
  plan,
  onRegisterWhatsApp,
  registering = false,
}: {
  plan: OutreachPlan;
  onRegisterWhatsApp?: () => void;
  registering?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  async function copyMessage() {
    try {
      await navigator.clipboard.writeText(plan.whatsappMessage);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={cn(
            "inline-flex items-center rounded-[3px] border px-1.5 py-[3px] font-mono text-[9px] uppercase tracking-[0.08em]",
            TONE_CLASS[plan.tone],
          )}
        >
          {TONE_LABEL[plan.tone]}
        </span>
        <span className="inline-flex items-center gap-1 font-mono text-[9px] uppercase tracking-[0.08em] text-ink-500">
          <MessageCircle size={10} aria-hidden="true" />
          primeiro contato: {CHANNEL_LABEL[plan.channel]}
        </span>
      </div>

      <section>
        <SectionTitle icon={<Target size={10} aria-hidden="true" />}>Estratégia</SectionTitle>
        <p className="font-display text-[17px] font-medium leading-tight text-ink-900">
          {plan.strategy}
        </p>
        <p className="mt-2 font-mono text-[8px] uppercase tracking-[0.12em] text-ink-500">
          Ângulo de marketing
        </p>
        <p className="mt-1 text-[12px] leading-relaxed text-ink-600">{plan.angle}</p>
      </section>

      <div className="grid gap-2.5 sm:grid-cols-2">
        <div className="border border-ink-100 bg-ink-50 p-3">
          <SectionTitle icon={<Gift size={10} aria-hidden="true" />}>Oferta</SectionTitle>
          <p className="text-[11.5px] leading-relaxed text-ink-700">{plan.offer}</p>
        </div>
        <div className="border border-ink-100 bg-ink-50 p-3">
          <SectionTitle icon={<Clock3 size={10} aria-hidden="true" />}>Melhor horário</SectionTitle>
          <p className="text-[11.5px] leading-relaxed text-ink-700">{plan.bestTime}</p>
        </div>
      </div>

      <section>
        <SectionTitle icon={<ShieldQuestion size={10} aria-hidden="true" />}>
          Objeções prováveis
        </SectionTitle>
        <ul className="space-y-2.5">
          {plan.objections.map((item) => (
            <li key={item.objection} className="border-l-2 border-ink-100 pl-3">
              <p className="text-[11.5px] font-medium leading-snug text-ink-800">
                “{item.objection}”
              </p>
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-ink-600">{item.response}</p>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <SectionTitle icon={<ListChecks size={10} aria-hidden="true" />}>Follow-up</SectionTitle>
        <ol className="space-y-1.5">
          {plan.followUp.map((step, index) => (
            <li key={step} className="flex gap-2 text-[11.5px] leading-relaxed text-ink-600">
              <span className="pt-0.5 font-mono text-[9px] text-ink-500 tabular-nums">
                {String(index + 1).padStart(2, "0")}
              </span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="border border-brand-200 bg-brand-50/60 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-brand-700">
            Mensagem pronta para WhatsApp
          </span>
          <button
            type="button"
            onClick={() => void copyMessage()}
            className="inline-flex items-center gap-1 px-1 py-0.5 font-mono text-[9px] uppercase tracking-[0.08em] text-brand-700 transition-colors hover:text-brand-900"
            aria-label="Copiar mensagem de WhatsApp"
          >
            {copied ? <Check size={10} aria-hidden="true" /> : <Copy size={10} aria-hidden="true" />}
            {copied ? "Copiado" : "Copiar"}
          </button>
        </div>
        <p className="mt-2 whitespace-pre-wrap text-[12.5px] leading-relaxed text-ink-800">
          {plan.whatsappMessage}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <WhatsAppButton url={plan.whatsappUrl} label="Abrir no WhatsApp" />
          {onRegisterWhatsApp ? (
            <button
              type="button"
              onClick={onRegisterWhatsApp}
              disabled={registering}
              className="btn btn-outline btn-sm"
              title="Marcar que a mensagem foi enviada do seu WhatsApp"
            >
              {registering ? (
                <LoaderCircle size={13} className="animate-spin" aria-hidden="true" />
              ) : (
                <Check size={13} aria-hidden="true" />
              )}
              {registering ? "Registrando…" : "Registrar envio"}
            </button>
          ) : null}
          <span className="font-mono text-[8.5px] uppercase tracking-[0.08em] text-ink-500">
            Você revisa e envia
          </span>
        </div>
      </section>

      <section className="border border-ink-100 bg-[#FFFDF8] p-3.5">
        <SectionTitle icon={<MessageCircle size={10} aria-hidden="true" />}>
          Roteiro de ligação
        </SectionTitle>
        <p className="font-display text-[13px] italic leading-relaxed text-ink-700">
          {plan.callScript}
        </p>
        <p className="mt-2 border-t border-ink-100 pt-2 text-[11.5px] leading-relaxed text-ink-600">
          <span className="font-mono text-[8.5px] uppercase tracking-[0.1em] text-ink-500">
            Próximo passo ·{" "}
          </span>
          {plan.nextStep}
        </p>
      </section>
    </div>
  );
}
