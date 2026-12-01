import { useState } from "react";
import type { BillingStatus } from "@shared/contracts";
import {
  CircleAlert,
  CreditCard,
  ExternalLink,
  LoaderCircle,
  Receipt,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { Skeleton } from "@/components/Skeleton";
import {
  createBillingCheckout,
  errorMessage,
  getBillingStatus,
  listBillingEvents,
} from "@/lib/api";
import { cn } from "@/lib/cn";
import { useAsync, useToast } from "@/lib/hooks";
import { formatBRL, formatDateShort, relativeTime } from "@/lib/format";

type Tone = "neutral" | "positive" | "warning" | "danger" | "brand";

const TONE: Record<Tone, string> = {
  neutral: "border-ink-200 bg-ink-50 text-ink-600",
  positive: "border-ok-500/25 bg-ok-50 text-ok-700",
  warning: "border-warn-500/25 bg-warn-50 text-warn-700",
  danger: "border-danger-500/25 bg-danger-50 text-danger-700",
  brand: "border-brand-200 bg-brand-50 text-brand-700",
};

const STATUS_META: Record<BillingStatus, { label: string; tone: Tone }> = {
  trial: { label: "Em teste", tone: "warning" },
  active: { label: "Ativo", tone: "positive" },
  past_due: { label: "Pagamento atrasado", tone: "danger" },
  cancelled: { label: "Cancelado", tone: "neutral" },
  mock: { label: "Modo mock", tone: "brand" },
};

/**
 * Cobrança do Farol (Asaas). Sem `ASAAS_API_KEY` o servidor responde em modo
 * mock: a tela mostra o estado e o botão cria apenas uma assinatura simulada.
 */
export function BillingSection() {
  const toast = useToast();
  const status = useAsync(() => getBillingStatus(), []);
  const events = useAsync(() => listBillingEvents(), []);
  const [busy, setBusy] = useState(false);
  const [lastCheckoutUrl, setLastCheckoutUrl] = useState<string | null>(null);

  const data = status.data;
  const meta = data ? STATUS_META[data.status] : null;

  async function handleCheckout() {
    if (busy) return;
    setBusy(true);
    try {
      const plan =
        data && (data.plan === "Essencial" || data.plan === "Rede") ? data.plan : undefined;
      const result = await createBillingCheckout(plan ? { plan } : {});
      setLastCheckoutUrl(result.checkoutUrl);
      toast.push(
        result.mock
          ? "Cobrança de demonstração criada. Nenhuma cobrança real foi feita."
          : "Cobrança criada. Abra o link para concluir a assinatura.",
        result.mock ? "info" : "success",
      );
      status.reload();
      events.reload();
    } catch (cause) {
      toast.push(errorMessage(cause), "error");
    } finally {
      setBusy(false);
    }
  }

  const checkoutUrl = data?.checkoutUrl ?? lastCheckoutUrl;

  return (
    <section className="card mt-4 overflow-hidden" aria-labelledby="billing-title">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-ink-100 px-5 py-4">
        <div>
          <h2
            id="billing-title"
            className="font-display text-[17px] font-medium leading-tight text-ink-900"
          >
            Plano e cobrança
          </h2>
          <p className="mt-0.5 text-[10.5px] text-ink-500">
            Assinatura do Farol e eventos do provedor — somente leitura.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {data ? (
            <span
              className={cn(
                "inline-flex items-center rounded-[3px] border px-2 py-[3px] font-mono text-[9px] uppercase tracking-[0.08em]",
                meta ? TONE[meta.tone] : TONE.neutral,
              )}
            >
              {meta?.label ?? data.status}
            </span>
          ) : null}
          <button
            type="button"
            className="rounded p-1 text-ink-500 transition-colors hover:bg-ink-50 hover:text-ink-700"
            onClick={() => {
              status.reload();
              events.reload();
            }}
            disabled={status.loading}
            aria-label="Atualizar plano e cobrança"
            title="Atualizar"
          >
            <RefreshCw
              size={13}
              className={status.loading ? "animate-spin" : undefined}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      {status.error && !data ? (
        <EmptyState
          compact
          icon={<CircleAlert size={17} aria-hidden="true" />}
          title="Não foi possível carregar a cobrança"
          description={status.error}
          action={
            <button type="button" className="btn btn-outline btn-sm" onClick={status.reload}>
              Tentar de novo
            </button>
          }
        />
      ) : status.loading && !data ? (
        <div className="grid gap-4 p-5 sm:grid-cols-[minmax(0,1fr)_260px]" aria-busy="true">
          <div className="space-y-2.5">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="h-7 w-40" />
            <Skeleton className="h-3 w-52" />
          </div>
          <Skeleton className="h-20 w-full" />
        </div>
      ) : data ? (
        <>
          <div className="grid gap-5 p-5 sm:grid-cols-[minmax(0,1fr)_260px]">
            <div>
              <p className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-ink-500">
                Plano contratado
              </p>
              <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <p className="font-display text-[24px] font-medium leading-none text-ink-900">
                  {data.plan}
                </p>
                <p className="font-display text-[16px] font-medium text-ink-600 tabular-nums">
                  {formatBRL(data.monthlyFeeCents)}
                  <span className="font-sans text-[10px] font-normal text-ink-500"> /mês</span>
                </p>
              </div>

              <dl className="mt-3 space-y-1.5 text-[11px]">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-ink-500">Provedor</dt>
                  <dd className="font-medium text-ink-800">
                    {data.provider === "mock" ? "Mock (sem cobrança)" : "Asaas"}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-ink-500">Teste</dt>
                  <dd className="text-ink-800">
                    {data.trialEndsAt ? `até ${formatDateShort(data.trialEndsAt)}` : "não se aplica"}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-ink-500">Último evento</dt>
                  <dd className="text-ink-800">
                    {data.lastEventAt ? relativeTime(data.lastEventAt) : "nenhum"}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="border border-ink-100 bg-ink-50/70 p-3.5">
              <p className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-ink-500">
                Identificadores
              </p>
              <div className="mt-2 space-y-2">
                <div>
                  <p className="font-mono text-[8px] uppercase tracking-[0.08em] text-ink-500">
                    Cliente
                  </p>
                  <p className="break-all font-mono text-[10px] leading-relaxed text-ink-700">
                    {data.customerId ?? "ainda não criado"}
                  </p>
                </div>
                <div>
                  <p className="font-mono text-[8px] uppercase tracking-[0.08em] text-ink-500">
                    Assinatura
                  </p>
                  <p className="break-all font-mono text-[10px] leading-relaxed text-ink-700">
                    {data.subscriptionId ?? "ainda não criada"}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {data.mock || data.status === "mock" ? (
            <div className="mx-5 mb-4 flex items-start gap-2 border border-dashed border-beam-600/40 bg-beam-100/40 px-3.5 py-3">
              <ShieldCheck size={14} className="mt-px shrink-0 text-beam-700" aria-hidden="true" />
              <p className="text-[10.5px] leading-relaxed text-beam-700">
                <strong className="font-semibold">Modo mock:</strong> nenhuma cobrança real será
                feita. O botão cria uma assinatura de demonstração e registra o evento localmente.
              </p>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink-100 bg-ink-50/50 px-5 py-3.5">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-[10.5px] text-ink-500">
                <Receipt size={11} aria-hidden="true" />
                {data.provider === "mock"
                  ? "Provider mock ativo neste ambiente"
                  : "Cobrança processada pelo Asaas"}
              </p>
              {checkoutUrl ? (
                <a
                  href={checkoutUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 inline-flex max-w-full items-center gap-1 break-all font-mono text-[9.5px] text-brand-700 underline underline-offset-4 hover:text-brand-800"
                >
                  Abrir link de checkout
                  <ExternalLink size={10} className="shrink-0" aria-hidden="true" />
                </a>
              ) : null}
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => void handleCheckout()}
              disabled={busy}
            >
              {busy ? (
                <LoaderCircle size={13} className="animate-spin" aria-hidden="true" />
              ) : (
                <CreditCard size={13} aria-hidden="true" />
              )}
              {busy ? "Criando…" : "Criar cobrança"}
            </button>
          </div>
        </>
      ) : null}

      {events.data && events.data.length > 0 ? (
        <div className="border-t border-ink-100">
          <div className="flex items-center justify-between gap-2 px-5 py-3">
            <h3 className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-ink-500">
              Eventos recentes
            </h3>
            <span className="font-mono text-[8.5px] text-ink-500 tabular-nums">
              {events.data.length}
            </span>
          </div>
          <ul className="divide-y divide-ink-100 border-t border-ink-100">
            {events.data.slice(0, 5).map((event) => (
              <li key={event.id} className="flex items-start justify-between gap-3 px-5 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-[11.5px] font-medium text-ink-800">
                    {event.eventType}
                  </p>
                  <p className="truncate font-mono text-[8.5px] uppercase tracking-[0.06em] text-ink-500">
                    {event.provider} · {event.externalId}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-[10.5px] text-ink-600">{event.status}</p>
                  <p className="font-mono text-[8.5px] uppercase tracking-[0.06em] text-ink-500">
                    {relativeTime(event.receivedAt)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
