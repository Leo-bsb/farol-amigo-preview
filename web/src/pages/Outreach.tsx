import { useState } from "react";
import type { QueueItem } from "@shared/contracts";
import { CircleAlert, MessageCircle, RefreshCw } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { OutreachCard } from "@/components/OutreachCard";
import { PageHeader } from "@/components/PageHeader";
import { SegmentedControl } from "@/components/SegmentedControl";
import { Skeleton } from "@/components/Skeleton";
import { StudentDrawer } from "@/components/StudentDrawer";
import { getOutreachPlan, createAction, errorMessage } from "@/lib/api";
import { useAsync, usePageTitle, useToast } from "@/lib/hooks";
import { formatBRL, formatNumber } from "@/lib/format";
import { needsFollowUp } from "@/lib/outreach";

type BandFilter = "all" | "high";
type ViewFilter = "all" | "followup";

export function Outreach() {
  usePageTitle("Abordagem");
  const toast = useToast();
  const [band, setBand] = useState<BandFilter>("all");
  const [view, setView] = useState<ViewFilter>("all");
  const [limit, setLimit] = useState(24);
  const [openId, setOpenId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // No follow-up buscamos mais casos para não esconder contatos antigos fora do top 24.
  const requestLimit = view === "followup" ? 100 : limit;
  const { data, error, loading, reload } = useAsync(
    () =>
      getOutreachPlan({
        band: band === "all" ? undefined : "high",
        limit: requestLimit,
      }),
    [band, limit, view],
  );

  const allItems = data?.items ?? [];
  const followUps = allItems.filter((item) => needsFollowUp(item));
  const visibleItems = view === "followup" ? followUps : allItems;

  function handleActionRegistered(_student: QueueItem) {
    reload();
  }

  async function registerWhatsApp(item: QueueItem) {
    setBusyId(item.id);
    try {
      await createAction({
        studentId: item.id,
        kind: "whatsapp",
        outcome: "reached",
        note: "Mensagem enviada pelo WhatsApp.",
      });
      toast.push("Contato por WhatsApp registrado.", "success");
      reload();
    } catch (cause) {
      toast.push(errorMessage(cause), "error");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Contenção de churn"
        title="Abordagem da semana"
        subtitle="Cada aluno mapeado já vem com estratégia, oferta, objeções e mensagem pronta. Abra o WhatsApp, revise e envie você mesmo."
        actions={
          <button
            type="button"
            onClick={reload}
            disabled={loading}
            className="btn btn-outline btn-sm"
            aria-label="Atualizar planos de abordagem"
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : undefined} aria-hidden="true" />
            Atualizar
          </button>
        }
      />

      {error && !data ? (
        <div className="mt-6">
          <EmptyState
            icon={<CircleAlert size={18} aria-hidden="true" />}
            title="Não foi possível carregar a abordagem"
            description={error}
            action={
              <button type="button" className="btn btn-primary btn-sm" onClick={reload}>
                Tentar de novo
              </button>
            }
          />
        </div>
      ) : loading && !data ? (
        <div className="mt-6 space-y-3">
          <Skeleton className="h-36 w-full" />
          <div className="grid gap-3 lg:grid-cols-2">
            {Array.from({ length: 4 }).map((_, index) => (
              <Skeleton key={index} className="h-72 w-full" />
            ))}
          </div>
        </div>
      ) : data ? (
        <>
          <section className="mt-6 bg-ink-900 px-5 py-5 text-white">
            <p className="flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.18em] text-beam-400">
              <MessageCircle size={11} aria-hidden="true" />
              Campanha da semana
            </p>
            <h2 className="mt-2 max-w-[820px] font-display text-[24px] font-medium leading-tight tracking-[-0.015em]">
              {data.campaign.headline}
            </h2>

            <div className="mt-5 grid gap-4 border-t border-white/10 pt-4 sm:grid-cols-3">
              <div>
                <p className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-ink-400">
                  Alunos na lista
                </p>
                <p className="mt-1 font-display text-[24px] font-medium leading-none tabular-nums">
                  {formatNumber(data.campaign.totalStudents)}
                </p>
              </div>
              <div>
                <p className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-ink-400">
                  Valor em jogo
                </p>
                <p className="mt-1 font-display text-[24px] font-medium leading-none text-beam-400 tabular-nums">
                  {formatBRL(data.campaign.totalValueAtRiskCents)}
                </p>
              </div>
              <div>
                <p className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-ink-400">
                  Motivos
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {data.campaign.byReason.map((reason) => (
                    <span
                      key={reason.code}
                      className="inline-flex items-center gap-1 border border-white/15 px-1.5 py-[3px] font-mono text-[8.5px] uppercase tracking-[0.06em] text-ink-200"
                      title={`${formatBRL(reason.valueAtRiskCents)} em jogo`}
                    >
                      {reason.label}
                      <span className="text-beam-400 tabular-nums">{reason.students}</span>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </section>

          <section className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
            {data.campaign.steps.map((step) => (
              <div key={step.day} className="border border-ink-100 bg-[#FFFDF8] p-3">
                <p className="font-mono text-[8.5px] uppercase tracking-[0.12em] text-beam-700">
                  {step.day}
                </p>
                <p className="mt-1 text-[12px] font-semibold text-ink-900">{step.title}</p>
                <p className="mt-1 text-[10.5px] leading-relaxed text-ink-500">{step.detail}</p>
              </div>
            ))}
          </section>

          <div className="mt-6 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-[20px] font-medium text-ink-900">
                Planos individuais
              </h2>
              <p className="mt-1 text-[11.5px] text-ink-500">
                {view === "followup"
                  ? `${followUps.length} contato(s) feito(s) há 2+ dias sem retorno. Priorize esta fila antes de buscar nomes novos.`
                  : `Mostrando ${allItems.length} de ${data.campaign.totalStudents} casos. Ordenados por exposição financeira; o link abre o WhatsApp com o texto já escrito.`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <SegmentedControl
                ariaLabel="Filtrar por faixa de risco"
                value={band}
                onChange={(value) => {
                  setBand(value as BandFilter);
                  setLimit(24);
                }}
                options={[
                  { value: "all", label: "Alto + médio" },
                  { value: "high", label: "Só alto" },
                ]}
              />
              <SegmentedControl
                ariaLabel="Filtrar por situacao do contato"
                value={view}
                onChange={(value) => setView(value as ViewFilter)}
                options={[
                  { value: "all", label: "Todos" },
                  { value: "followup", label: "Follow-up" },
                ]}
              />
            </div>
          </div>

          {visibleItems.length === 0 ? (
            <div className="mt-4">
              <EmptyState
                icon={<MessageCircle size={18} aria-hidden="true" />}
                title={view === "followup" ? "Nenhum follow-up vencido" : "Nenhum aluno nesta faixa"}
                description={
                  view === "followup"
                    ? "Todo contato recente já teve retorno ou recusa registrada. Bom sinal."
                    : "A fila está em dia. Volte na próxima atualização de risco."
                }
              />
            </div>
          ) : (
            <div className="mt-3 grid gap-3 lg:grid-cols-2">
              {visibleItems.map((item, index) => (
                <OutreachCard
                  key={item.id}
                  item={item}
                  index={index}
                  onOpen={() => setOpenId(item.id)}
                  onRegisterWhatsApp={() => void registerWhatsApp(item)}
                  registering={busyId === item.id}
                />
              ))}
              {view === "all" && data.items.length < data.campaign.totalStudents && limit < 100 ? (
                <div className="flex justify-center lg:col-span-2">
                  <button
                    type="button"
                    onClick={() => setLimit((value) => Math.min(100, value + 24))}
                    disabled={loading}
                    className="btn btn-outline btn-sm"
                  >
                    Mostrar mais {Math.min(24, data.campaign.totalStudents - data.items.length)} casos
                  </button>
                </div>
              ) : null}
            </div>
          )}
        </>
      ) : null}

      {openId ? (
        <StudentDrawer
          studentId={openId}
          onClose={() => setOpenId(null)}
          onActionRegistered={handleActionRegistered}
        />
      ) : null}
    </div>
  );
}
