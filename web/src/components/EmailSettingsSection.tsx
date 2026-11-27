import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, RefObject } from "react";
import { createPortal } from "react-dom";
import type {
  EmailLogEntry,
  EmailPreviewResponse,
  EmailProvider,
  EmailSettings,
  EmailStatus,
} from "@shared/contracts";
import {
  CalendarClock,
  Check,
  CircleAlert,
  Eye,
  LoaderCircle,
  Mail,
  Plus,
  RefreshCw,
  Send,
  TriangleAlert,
  X,
} from "lucide-react";
import {
  errorMessage,
  getEmailLog,
  getEmailPreview,
  getEmailSettings,
  sendEmail,
  updateEmailSettings,
} from "@/lib/api";
import { cn } from "@/lib/cn";
import { useAsync, useToast } from "@/lib/hooks";
import {
  capitalize,
  formatBRL,
  formatDateLong,
  formatDateShort,
  parseDate,
  relativeTime,
} from "@/lib/format";

const WEEKDAYS = [
  "Domingo",
  "Segunda-feira",
  "Terça-feira",
  "Quarta-feira",
  "Quinta-feira",
  "Sexta-feira",
  "Sábado",
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;

interface Draft {
  enabled: boolean;
  recipients: string[];
  weekday: number;
  hour: number;
}

const STATUS: Record<EmailStatus, { label: string; cls: string }> = {
  sent: { label: "Enviado", cls: "border-ok-500/30 bg-ok-50 text-ok-700" },
  preview: { label: "Prévia", cls: "border-beam-300 bg-[#FFFDF8] text-beam-700" },
  failed: { label: "Falhou", cls: "border-danger-500/30 bg-danger-50 text-danger-700" },
};

const PROVIDER_LABEL: Record<EmailProvider, string> = {
  resend: "Resend",
  preview: "Modo prévia",
};

function toDraft(settings: EmailSettings): Draft {
  return {
    enabled: settings.enabled,
    recipients: [...settings.recipients],
    weekday: settings.weekday,
    hour: settings.hour,
  };
}

function formatSendDate(value: string | null, timeZone: string): string {
  const date = parseDate(value);
  if (!date) return "—";
  try {
    const day = new Intl.DateTimeFormat("pt-BR", {
      weekday: "long",
      day: "2-digit",
      month: "long",
      timeZone,
    }).format(date);
    const time = new Intl.DateTimeFormat("pt-BR", {
      hour: "2-digit",
      hour12: false,
      timeZone,
    }).format(date);
    return `${capitalize(day)} · ${time}h`;
  } catch {
    return `${formatDateLong(date)} · ${String(date.getHours()).padStart(2, "0")}h`;
  }
}

export function EmailSettingsSection() {
  const toast = useToast();
  const email = useAsync(() => getEmailSettings(), []);
  const log = useAsync(() => getEmailLog(5), []);

  const [draft, setDraft] = useState<Draft | null>(null);
  const [baseline, setBaseline] = useState<Draft | null>(null);
  const [newRecipient, setNewRecipient] = useState("");
  const [recipientError, setRecipientError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [previewOpen, setPreviewOpen] = useState(false);
  const [preview, setPreview] = useState<EmailPreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  const settings = email.data?.settings ?? null;
  const loading = email.loading && !email.data;

  useEffect(() => {
    if (!settings) return;
    const next = toDraft(settings);
    setDraft(next);
    setBaseline(next);
  }, [settings]);

  useEffect(() => {
    if (!previewOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !sending) setPreviewOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previous;
    };
  }, [previewOpen, sending]);

  const dirty = useMemo(() => {
    if (!draft || !baseline) return false;
    return JSON.stringify(draft) !== JSON.stringify(baseline);
  }, [draft, baseline]);

  const recipientsValid =
    draft !== null && draft.recipients.length >= 1 && draft.recipients.length <= 10;

  function addRecipient(raw: string): boolean {
    if (!draft) return false;
    const value = raw.trim();
    if (!value) return false;
    if (!EMAIL_RE.test(value)) {
      setRecipientError("Digite um e-mail válido, como nome@academia.com.br.");
      return false;
    }
    if (draft.recipients.some((item) => item.toLowerCase() === value.toLowerCase())) {
      setRecipientError("Esse e-mail já está na lista.");
      return false;
    }
    if (draft.recipients.length >= 10) {
      setRecipientError("O limite é de 10 destinatários por organização.");
      return false;
    }
    setDraft({ ...draft, recipients: [...draft.recipients, value] });
    setNewRecipient("");
    setRecipientError(null);
    return true;
  }

  function onRecipientSubmit(event: FormEvent) {
    event.preventDefault();
    addRecipient(newRecipient);
  }

  function removeRecipient(value: string) {
    if (!draft) return;
    setRecipientError(null);
    setDraft({ ...draft, recipients: draft.recipients.filter((item) => item !== value) });
  }

  async function save() {
    if (!draft) return;

    let recipients = draft.recipients;
    const pending = newRecipient.trim();
    if (pending) {
      if (!EMAIL_RE.test(pending)) {
        setRecipientError("Digite um e-mail válido, como nome@academia.com.br.");
        return;
      }
      if (recipients.some((item) => item.toLowerCase() === pending.toLowerCase())) {
        setRecipientError("Esse e-mail já está na lista.");
        return;
      }
      if (recipients.length >= 10) {
        setRecipientError("O limite é de 10 destinatários por organização.");
        return;
      }
      recipients = [...recipients, pending];
    }

    if (recipients.length === 0) {
      setRecipientError("Inclua pelo menos um destinatário antes de salvar.");
      return;
    }
    if (recipients.length > 10) {
      setRecipientError("O limite é de 10 destinatários por organização.");
      return;
    }

    setSaving(true);
    setSaveError(null);
    setRecipientError(null);
    try {
      const result = await updateEmailSettings({ ...draft, recipients });
      email.setData(result);
      const next = toDraft(result.settings);
      setDraft(next);
      setBaseline(next);
      setNewRecipient("");
      setPreview(null);
      toast.push("Agenda do e-mail de segunda salva.", "success");
    } catch (cause) {
      const message = errorMessage(cause);
      setSaveError(message);
      toast.push(message, "error");
    } finally {
      setSaving(false);
    }
  }

  async function openPreview() {
    setPreviewOpen(true);
    setConfirming(false);
    setSendError(null);
    if (preview) return;
    setPreviewLoading(true);
    setPreviewError(null);
    try {
      setPreview(await getEmailPreview());
    } catch (cause) {
      setPreviewError(errorMessage(cause));
    } finally {
      setPreviewLoading(false);
    }
  }

  async function sendNow() {
    setSending(true);
    setSendError(null);
    try {
      const result = await sendEmail();
      if (result.preview) {
        const outboxFile = result.outboxFile?.replace(/\\/g, "/").split("/").pop();
        toast.push(
          outboxFile
            ? `Modo prévia: e-mail gravado em server/data/outbox/${outboxFile}.`
            : "Modo prévia: e-mail gravado em server/data/outbox/.",
          "info",
        );
      } else {
        toast.push(
          `E-mail enviado para ${formatCount(result.log.recipients.length, "destinatário", "destinatários")}.`,
          "success",
        );
      }
      setPreviewOpen(false);
      setPreview(null);
      log.reload();
      email.reload();
    } catch (cause) {
      const message = errorMessage(cause);
      setSendError(message);
      toast.push(message, "error");
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="card mt-4 overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-ink-100 px-5 py-4">
        <div className="min-w-0">
          <p className="font-mono text-[8.5px] uppercase tracking-[0.18em] text-beam-700">
            Automação · toda segunda
          </p>
          <h2 className="mt-1.5 font-display text-[23px] font-medium leading-none text-ink-900">
            E-mail de segunda
          </h2>
          <p className="mt-1.5 max-w-[520px] text-[10.5px] leading-relaxed text-ink-500">
            A fila de ligação sai pronta às 7h. Quem recebe abre, liga e registra o desfecho.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {settings ? (
            <span
              className={cn(
                "inline-flex items-center gap-1.5 border px-2 py-1 font-mono text-[9px] uppercase tracking-[0.1em]",
                settings.enabled
                  ? "border-ok-500/30 bg-ok-50 text-ok-700"
                  : "border-ink-200 bg-ink-50 text-ink-500",
              )}
            >
              <span
                className={cn(
                  "h-[5px] w-[5px] rounded-[1px]",
                  settings.enabled ? "bg-ok-500" : "bg-ink-400",
                )}
                aria-hidden="true"
              />
              {settings.enabled ? "Ativo" : "Desativado"}
            </span>
          ) : null}
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => void openPreview()}
            disabled={loading}
          >
            <Eye size={13} aria-hidden="true" />
            Ver prévia
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => void save()}
            disabled={!draft || !dirty || !recipientsValid || saving}
          >
            {saving ? <LoaderCircle size={13} className="animate-spin" aria-hidden="true" /> : null}
            {saving ? "Salvando…" : "Salvar"}
          </button>
        </div>
      </div>

      {email.error && !email.data ? (
        <div className="p-5">
          <div className="flex flex-col items-start gap-3 border border-danger-500/20 bg-danger-50/50 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <TriangleAlert size={16} className="mt-px shrink-0 text-danger-700" aria-hidden="true" />
              <div>
                <p className="text-[12.5px] font-semibold text-ink-900">
                  A agenda de e-mail não respondeu
                </p>
                <p className="mt-0.5 text-[11.5px] leading-relaxed text-ink-600">{email.error}</p>
              </div>
            </div>
            <button type="button" className="btn btn-outline btn-sm" onClick={email.reload}>
              <RefreshCw size={12} aria-hidden="true" />
              Tentar de novo
            </button>
          </div>
        </div>
      ) : loading || !settings || !draft ? (
        <div className="space-y-4 p-5">
          <div className="grid gap-3 sm:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="border border-ink-100 p-3">
                <div className="skeleton h-2.5 w-20" />
                <div className="skeleton mt-2 h-4 w-28" />
              </div>
            ))}
          </div>
          <div className="skeleton h-24 w-full" />
          <div className="skeleton h-16 w-full" />
        </div>
      ) : (
        <>
          {/* Status */}
          <div className="grid border-b border-ink-100 sm:grid-cols-2 xl:grid-cols-4">
            <div className="flex items-center justify-between gap-3 border-b border-ink-100 px-5 py-4 sm:border-r xl:border-b-0">
              <div>
                <p className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-ink-500">
                  Disparo automático
                </p>
                <p className="mt-1.5 text-[12.5px] font-medium text-ink-900">
                  {draft.enabled ? "Ativo" : "Desativado"}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={draft.enabled}
                aria-label="Ativar ou desativar o e-mail de segunda"
                onClick={() => setDraft({ ...draft, enabled: !draft.enabled })}
                className={cn(
                  "relative h-[20px] w-[36px] shrink-0 rounded-full border transition-colors",
                  draft.enabled
                    ? "border-brand-600 bg-brand-600"
                    : "border-ink-300 bg-ink-100",
                )}
              >
                <span
                  className={cn(
                    "absolute top-[2px] h-[14px] w-[14px] rounded-full bg-[#FFFDF8] transition-all",
                    draft.enabled ? "left-[18px]" : "left-[2px]",
                  )}
                  aria-hidden="true"
                />
              </button>
            </div>

            <div className="border-b border-ink-100 px-5 py-4 sm:border-r xl:border-b-0">
              <p className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-ink-500">
                Próximo envio
              </p>
              <p className="mt-1.5 truncate text-[12.5px] font-medium text-ink-900">
                {settings.enabled ? formatSendDate(settings.nextSendAt, settings.timezone) : "Pausado"}
              </p>
              <p className="mt-0.5 font-mono text-[8.5px] uppercase tracking-[0.08em] text-ink-500">
                {settings.timezone}
              </p>
            </div>

            <div className="border-b border-ink-100 px-5 py-4 sm:border-r sm:border-b-0">
              <p className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-ink-500">
                Provider
              </p>
              <p className="mt-1.5 inline-flex items-center gap-1.5 text-[12.5px] font-medium text-ink-900">
                {settings.provider === "resend" ? (
                  <Check size={12} className="text-ok-600" aria-hidden="true" />
                ) : (
                  <Mail size={12} className="text-beam-600" aria-hidden="true" />
                )}
                {PROVIDER_LABEL[settings.provider]}
              </p>
              <p className="mt-0.5 truncate font-mono text-[8.5px] uppercase tracking-[0.06em] text-ink-500">
                {settings.fromAddress}
              </p>
            </div>

            <div className="px-5 py-4">
              <p className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-ink-500">
                Último envio
              </p>
              <p className="mt-1.5 truncate text-[12.5px] font-medium text-ink-900">
                {settings.lastSentAt ? relativeTime(settings.lastSentAt) : "Ainda não saiu"}
              </p>
              <p className="mt-0.5 font-mono text-[8.5px] uppercase tracking-[0.06em] text-ink-500">
                {settings.lastSentAt ? formatDateShort(settings.lastSentAt) : "sem registro"}
              </p>
            </div>
          </div>

          <div className="grid gap-6 p-5 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div className="min-w-0">
              {/* Destinatários */}
              <div>
                <div className="flex items-baseline justify-between gap-3">
                  <label
                    htmlFor="email-recipient"
                    className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink-500"
                  >
                    Destinatários
                  </label>
                  <span className="font-mono text-[8.5px] uppercase tracking-[0.08em] text-ink-500 tabular-nums">
                    {draft.recipients.length}/10
                  </span>
                </div>

                <div className="mt-2 flex flex-wrap gap-1.5">
                  {draft.recipients.map((recipient) => (
                    <span
                      key={recipient}
                      className="inline-flex items-center gap-1.5 border border-ink-200 bg-ink-50 py-1 pl-2 pr-1 font-mono text-[10px] text-ink-700"
                    >
                      {recipient}
                      <button
                        type="button"
                        onClick={() => removeRecipient(recipient)}
                        className="rounded-[2px] p-0.5 text-ink-500 transition-colors hover:bg-ink-100 hover:text-danger-700"
                        aria-label={`Remover ${recipient} dos destinatários`}
                      >
                        <X size={10} aria-hidden="true" />
                      </button>
                    </span>
                  ))}
                  {draft.recipients.length === 0 ? (
                    <span className="text-[11px] text-ink-500">
                      Nenhum destinatário. Inclua ao menos um.
                    </span>
                  ) : null}
                </div>

                <form onSubmit={onRecipientSubmit} className="mt-2.5 flex gap-2">
                  <input
                    id="email-recipient"
                    type="email"
                    value={newRecipient}
                    onChange={(event) => {
                      setNewRecipient(event.target.value);
                      setRecipientError(null);
                    }}
                    className="field h-8 max-w-[300px] text-[11.5px]"
                    placeholder="equipe@academia.com.br"
                    aria-label="Adicionar e-mail de destinatário"
                    aria-invalid={recipientError ? true : undefined}
                    aria-describedby={recipientError ? "email-recipient-error" : undefined}
                  />
                  <button type="submit" className="btn btn-outline btn-sm">
                    <Plus size={12} aria-hidden="true" />
                    Incluir
                  </button>
                </form>

                {recipientError ? (
                  <p
                    id="email-recipient-error"
                    className="mt-1.5 flex items-start gap-1.5 text-[10.5px] text-danger-700"
                    role="alert"
                  >
                    <CircleAlert size={11} className="mt-px shrink-0" aria-hidden="true" />
                    {recipientError}
                  </p>
                ) : (
                  <p className="mt-1.5 text-[10px] text-ink-500">
                    De 1 a 10 e-mails. Duplicados são ignorados.
                  </p>
                )}
              </div>

              {/* Agenda */}
              <div className="mt-5 border-t border-ink-100 pt-5">
                <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink-500">
                  Agenda
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <label htmlFor="email-weekday" className="sr-only">
                    Dia da semana
                  </label>
                  <select
                    id="email-weekday"
                    value={draft.weekday}
                    onChange={(event) => setDraft({ ...draft, weekday: Number(event.target.value) })}
                    className="field h-8 w-[170px] text-[11.5px]"
                  >
                    {WEEKDAYS.map((label, index) => (
                      <option key={label} value={index}>
                        {label}
                      </option>
                    ))}
                  </select>

                  <label htmlFor="email-hour" className="sr-only">
                    Hora do envio
                  </label>
                  <select
                    id="email-hour"
                    value={draft.hour}
                    onChange={(event) => setDraft({ ...draft, hour: Number(event.target.value) })}
                    className="field h-8 w-[92px] text-[11.5px] tabular-nums"
                  >
                    {Array.from({ length: 24 }).map((_, hour) => (
                      <option key={hour} value={hour}>
                        {String(hour).padStart(2, "0")}:00
                      </option>
                    ))}
                  </select>

                  <span className="font-mono text-[8.5px] uppercase tracking-[0.08em] text-ink-500">
                    {settings.timezone}
                  </span>
                </div>
                <p className="mt-2 text-[10px] leading-relaxed text-ink-500">
                  O agendador confere a cada minuto e não repete o envio no mesmo dia.
                </p>
              </div>

              {saveError ? (
                <p className="mt-3 flex items-start gap-1.5 text-[11px] text-danger-700" role="alert">
                  <CircleAlert size={12} className="mt-px shrink-0" aria-hidden="true" />
                  {saveError}
                </p>
              ) : null}
            </div>

            {/* Coluna de contexto */}
            <aside className="min-w-0">
              {settings.provider === "preview" ? (
                <div className="border border-beam-300/70 bg-[#FFFDF8] p-3.5">
                  <p className="flex items-center gap-1.5 font-mono text-[8.5px] uppercase tracking-[0.14em] text-beam-700">
                    <TriangleAlert size={11} aria-hidden="true" />
                    Modo prévia
                  </p>
                  <p className="mt-1.5 text-[10.5px] leading-relaxed text-ink-600">
                    Sem <code className="font-mono text-[10px]">RESEND_API_KEY</code>, o e-mail é
                    gravado em{" "}
                    <code className="font-mono text-[10px]">server/data/outbox/</code>. Nada é
                    enviado pela rede.
                  </p>
                </div>
              ) : (
                <div className="border border-ink-100 bg-ink-50 p-3.5">
                  <p className="flex items-center gap-1.5 font-mono text-[8.5px] uppercase tracking-[0.14em] text-ok-700">
                    <Check size={11} aria-hidden="true" />
                    Envio real
                  </p>
                  <p className="mt-1.5 text-[10.5px] leading-relaxed text-ink-600">
                    O disparo usa o Resend. Se falhar, o erro fica no histórico abaixo.
                  </p>
                </div>
              )}

              <div className="mt-3 border border-ink-100 p-3.5">
                <p className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-ink-500">
                  O que chega
                </p>
                <ul className="mt-2 space-y-1.5 text-[10.5px] leading-relaxed text-ink-600">
                  <li>· Os 5 nomes da fila diversificada</li>
                  <li>· Valor em jogo e motivo principal</li>
                  <li>· Roteiro curto para cada ligação</li>
                </ul>
                <button
                  type="button"
                  onClick={() => void openPreview()}
                  className="mt-3 inline-flex items-center gap-1 font-mono text-[9px] uppercase tracking-[0.1em] text-brand-700 hover:text-brand-900"
                >
                  Ver o e-mail inteiro
                  <Eye size={10} aria-hidden="true" />
                </button>
              </div>
            </aside>
          </div>

          {/* Histórico */}
          <div className="border-t border-ink-100">
            <div className="flex items-center justify-between gap-2 px-5 py-3">
              <div>
                <h3 className="font-display text-[16px] font-medium text-ink-900">Histórico</h3>
                <p className="font-mono text-[8.5px] uppercase tracking-[0.1em] text-ink-500">
                  últimas 5 execuções
                </p>
              </div>
              <button
                type="button"
                onClick={log.reload}
                className="inline-flex items-center gap-1 px-1.5 py-1 font-mono text-[9px] uppercase tracking-[0.08em] text-ink-500 transition-colors hover:text-ink-900"
                aria-label="Atualizar histórico de e-mails"
              >
                <RefreshCw size={10} aria-hidden="true" />
                Atualizar
              </button>
            </div>

            {log.loading && !log.data ? (
              <div className="space-y-px border-t border-ink-100">
                {Array.from({ length: 3 }).map((_, index) => (
                  <div key={index} className="flex items-center gap-3 px-5 py-3">
                    <div className="skeleton h-3 w-16" />
                    <div className="skeleton h-4 w-16" />
                    <div className="skeleton h-3 flex-1" />
                  </div>
                ))}
              </div>
            ) : log.error && !log.data ? (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ink-100 px-5 py-3">
                <p className="flex items-center gap-1.5 text-[11px] text-danger-700">
                  <CircleAlert size={12} aria-hidden="true" />
                  {log.error}
                </p>
                <button type="button" className="btn btn-ghost btn-xs" onClick={log.reload}>
                  Tentar de novo
                </button>
              </div>
            ) : log.data && log.data.length > 0 ? (
              <ul className="border-t border-ink-100">
                {log.data.slice(0, 5).map((entry) => (
                  <HistoryRow key={entry.id} entry={entry} />
                ))}
              </ul>
            ) : (
              <p className="border-t border-ink-100 px-5 py-5 text-[11.5px] text-ink-500">
                Nenhum envio registrado ainda. A primeira segunda-feira aparece aqui.
              </p>
            )}
          </div>
        </>
      )}

      {previewOpen ? (
        <PreviewModal
          preview={preview}
          loading={previewLoading}
          error={previewError}
          provider={settings?.provider ?? "preview"}
          recipientCount={settings?.recipients.length ?? 0}
          confirming={confirming}
          sending={sending}
          sendError={sendError}
          onConfirm={() => setConfirming(true)}
          onCancelConfirm={() => setConfirming(false)}
          onSend={() => void sendNow()}
          onRetry={() => {
            setPreview(null);
            void openPreview();
          }}
          onClose={() => {
            if (!sending) setPreviewOpen(false);
          }}
          closeRef={closeRef}
        />
      ) : null}
    </section>
  );
}

function HistoryRow({ entry }: { entry: EmailLogEntry }) {
  const status = STATUS[entry.status];
  return (
    <li className="grid gap-2 border-b border-ink-100 px-5 py-3 last:border-b-0 sm:grid-cols-[96px_84px_minmax(0,1fr)] sm:items-start sm:gap-3">
      <div>
        <p className="font-mono text-[9.5px] uppercase tracking-[0.06em] text-ink-600 tabular-nums">
          {formatDateShort(entry.sentAt)}
        </p>
        <p className="font-mono text-[8px] uppercase tracking-[0.06em] text-ink-500">
          {relativeTime(entry.sentAt)}
        </p>
      </div>
      <span
        className={cn(
          "inline-flex w-fit items-center gap-1 border px-1.5 py-[2px] font-mono text-[8.5px] uppercase tracking-[0.08em]",
          status.cls,
        )}
      >
        {status.label}
      </span>
      <div className="min-w-0">
        <p className="truncate text-[11.5px] font-medium text-ink-800">{entry.subject}</p>
        <p className="truncate font-mono text-[9px] text-ink-500">
          {entry.recipients.join(" · ") || "sem destinatários"} · {entry.itemCount}{" "}
          {entry.itemCount === 1 ? "aluno" : "alunos"} · {PROVIDER_LABEL[entry.provider]}
        </p>
        {entry.error ? (
          <p className="mt-1 flex items-start gap-1 text-[10px] text-danger-700">
            <CircleAlert size={10} className="mt-px shrink-0" aria-hidden="true" />
            {entry.error}
          </p>
        ) : null}
      </div>
    </li>
  );
}

interface PreviewModalProps {
  preview: EmailPreviewResponse | null;
  loading: boolean;
  error: string | null;
  provider: EmailProvider;
  recipientCount: number;
  confirming: boolean;
  sending: boolean;
  sendError: string | null;
  onConfirm: () => void;
  onCancelConfirm: () => void;
  onSend: () => void;
  onRetry: () => void;
  onClose: () => void;
  closeRef: RefObject<HTMLButtonElement>;
}

function PreviewModal({
  preview,
  loading,
  error,
  provider,
  recipientCount,
  confirming,
  sending,
  sendError,
  onConfirm,
  onCancelConfirm,
  onSend,
  onRetry,
  onClose,
  closeRef,
}: PreviewModalProps) {
  const recipients = preview?.recipientCount ?? recipientCount;

  return createPortal(
    <div className="fixed inset-0 z-[95] flex items-center justify-center p-3 sm:p-5">
      <div
        className="animate-fade absolute inset-0 bg-ink-950/50"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="email-preview-title"
        className="animate-rise relative flex max-h-[92vh] w-full max-w-[900px] flex-col border border-ink-100 bg-[#FFFDF8] shadow-pop"
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-ink-100 px-5 py-3.5">
          <div className="min-w-0">
            <p className="font-mono text-[8.5px] uppercase tracking-[0.16em] text-beam-700">
              Prévia do e-mail
            </p>
            <h2
              id="email-preview-title"
              className="mt-1 truncate font-display text-[20px] font-medium leading-tight text-ink-900"
            >
              {preview?.subject ?? "Carregando o e-mail de segunda…"}
            </h2>
            {preview ? (
              <p className="mt-1 font-mono text-[8.5px] uppercase tracking-[0.08em] text-ink-500 tabular-nums">
                {preview.itemCount} {preview.itemCount === 1 ? "aluno" : "alunos"} ·{" "}
                {recipients} {recipients === 1 ? "destinatário" : "destinatários"} ·{" "}
                {formatBRL(preview.valueAtRiskCents)} em jogo
              </p>
            ) : null}
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            disabled={sending}
            className="rounded p-1 text-ink-500 transition-colors hover:bg-ink-50 hover:text-ink-700"
            aria-label="Fechar prévia do e-mail"
          >
            <X size={17} aria-hidden="true" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-hidden bg-ink-100/50">
          {loading ? (
            <div className="flex h-[70vh] items-center justify-center">
              <div className="flex items-center gap-2 text-[11.5px] text-ink-500">
                <LoaderCircle size={14} className="animate-spin" aria-hidden="true" />
                Montando a prévia com a fila de hoje…
              </div>
            </div>
          ) : error ? (
            <div className="flex h-[70vh] flex-col items-center justify-center gap-3 px-6 text-center">
              <TriangleAlert size={20} className="text-danger-700" aria-hidden="true" />
              <p className="text-[12.5px] font-medium text-ink-900">
                Não foi possível montar a prévia
              </p>
              <p className="max-w-[420px] text-[11.5px] leading-relaxed text-ink-500">{error}</p>
              <button type="button" className="btn btn-outline btn-sm" onClick={onRetry}>
                <RefreshCw size={12} aria-hidden="true" />
                Tentar de novo
              </button>
            </div>
          ) : preview ? (
            <iframe
              title="Prévia do e-mail de segunda"
              srcDoc={preview.html}
              sandbox="allow-same-origin"
              className="h-[70vh] w-full border-0 bg-white"
            />
          ) : null}
        </div>

        <div className="shrink-0 border-t border-ink-100 px-5 py-3.5">
          {sendError ? (
            <p className="mb-2 flex items-start gap-1.5 text-[11px] text-danger-700" role="alert">
              <CircleAlert size={12} className="mt-px shrink-0" aria-hidden="true" />
              {sendError}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              {provider === "preview" ? (
                <>
                  <Mail size={13} className="shrink-0 text-beam-600" aria-hidden="true" />
                  <p className="text-[10.5px] leading-relaxed text-ink-500">
                    Modo prévia: sem <code className="font-mono text-[10px]">RESEND_API_KEY</code>,
                    o e-mail é gravado em{" "}
                    <code className="font-mono text-[10px]">server/data/outbox/</code>.
                  </p>
                </>
              ) : (
                <>
                  <CalendarClock size={13} className="shrink-0 text-ink-500" aria-hidden="true" />
                  <p className="text-[10.5px] leading-relaxed text-ink-500">
                    O envio usa os destinatários salvos e a fila do momento.
                  </p>
                </>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {confirming ? (
                <>
                  <span className="text-[11px] text-ink-600">
                    Enviar para {recipients}?
                  </span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={onCancelConfirm}
                    disabled={sending}
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={onSend}
                    disabled={sending}
                  >
                    {sending ? (
                      <LoaderCircle size={13} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <Send size={12} aria-hidden="true" />
                    )}
                    {sending ? "Enviando…" : "Confirmar envio"}
                  </button>
                </>
              ) : (
                <>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
                    Fechar
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={onConfirm}
                    disabled={!preview}
                  >
                    <Send size={12} aria-hidden="true" />
                    Enviar agora
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function formatCount(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}
