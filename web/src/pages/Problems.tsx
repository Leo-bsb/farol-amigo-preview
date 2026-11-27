import { useState } from "react";
import type { ProblemType } from "@shared/contracts";
import {
  CircleAlert,
  CircleCheckBig,
  Layers,
  ListChecks,
  RefreshCw,
  Target,
  TriangleAlert,
  Wallet,
} from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { ProblemCard } from "@/components/ProblemCard";
import { SegmentedControl } from "@/components/SegmentedControl";
import { Skeleton } from "@/components/Skeleton";
import { StatCard } from "@/components/StatCard";
import { StudentDrawer } from "@/components/StudentDrawer";
import { getProblems } from "@/lib/api";
import { useAsync, usePageTitle, useToast } from "@/lib/hooks";
import { formatBRL, formatNumber, relativeTime } from "@/lib/format";

type TypeFilter = "all" | ProblemType;
type Horizon = 7 | 30 | 90;

export function Problems() {
  usePageTitle("Antecipação");
  const toast = useToast();
  const [horizon, setHorizon] = useState<Horizon>(7);
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [openId, setOpenId] = useState<string | null>(null);

  const { data, error, loading, reload } = useAsync(() => getProblems(horizon), [horizon]);

  const problems = data?.problems ?? [];
  const visibleProblems =
    typeFilter === "all"
      ? problems
      : problems.filter((problem) =>
          typeFilter === "compound"
            ? problem.type === "compound"
            : problem.signals.includes(typeFilter),
        );

  const totalCount = data?.summary.total ?? 0;
  const openCount = data?.summary.open ?? 0;
  const monitoringCount = Math.max(0, totalCount - openCount);

  function countOf(type: ProblemType): number {
    if (type === "compound") {
      return data?.summary.byType.find((item) => item.type === "compound")?.count ?? 0;
    }
    return problems.filter((problem) => problem.signals.includes(type)).length;
  }

  function handleRefresh() {
    reload();
    toast.push("Buscando novas previsões do horizonte.", "info");
  }

  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="Centro de problemas"
        title="Antecipação"
        subtitle="O que vai acontecer, qual o impacto financeiro, a evidência por trás da previsão e o que fazer — antes de o problema aparecer na receita."
        actions={
          <button
            type="button"
            onClick={handleRefresh}
            disabled={loading}
            className="btn btn-outline btn-sm"
            aria-label="Atualizar previsões de problemas"
          >
            <RefreshCw
              size={13}
              className={loading ? "animate-spin" : undefined}
              aria-hidden="true"
            />
            Atualizar
          </button>
        }
      />

      <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="mb-1.5 font-mono text-[8.5px] uppercase tracking-[0.14em] text-ink-500">
            Horizonte
          </p>
          <SegmentedControl
            ariaLabel="Horizonte de antecipação"
            value={String(horizon)}
            onChange={(value) => setHorizon(Number(value) as Horizon)}
            options={[
              { value: "7", label: "7 dias" },
              { value: "30", label: "30 dias" },
              { value: "90", label: "90 dias" },
            ]}
          />
        </div>
        <div>
          <p className="mb-1.5 font-mono text-[8.5px] uppercase tracking-[0.14em] text-ink-500">
            Tipo de problema
          </p>
          <SegmentedControl
            ariaLabel="Filtrar por tipo de problema"
            value={typeFilter}
            onChange={(value) => setTypeFilter(value as TypeFilter)}
            options={[
              { value: "all", label: "Todos", count: totalCount },
              { value: "churn", label: "Evasão", count: countOf("churn") },
              { value: "payment", label: "Inadimplência", count: countOf("payment") },
              { value: "training", label: "Treino", count: countOf("training") },
              { value: "compound", label: "Compostos", count: countOf("compound") },
            ]}
          />
        </div>
      </div>

      {error && data ? (
        <p
          role="status"
          className="mt-3 border border-danger-500/25 bg-danger-50 px-3 py-2 text-[11.5px] leading-relaxed text-danger-700"
        >
          Não foi possível atualizar as previsões: {error}
        </p>
      ) : null}

      {error && !data ? (
        <div className="mt-6">
          <EmptyState
            icon={<TriangleAlert size={18} aria-hidden="true" />}
            title="Não foi possível carregar a antecipação"
            description={error}
            action={
              <button type="button" className="btn btn-primary btn-sm" onClick={reload}>
                Tentar de novo
              </button>
            }
          />
        </div>
      ) : loading && !data ? (
        <div className="mt-5 space-y-3" aria-busy="true" aria-label="Carregando antecipação">
          <Skeleton className="h-16 w-full" />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <Skeleton key={index} className="h-32 w-full" />
            ))}
          </div>
          <div className="grid gap-3 xl:grid-cols-2">
            {Array.from({ length: 2 }).map((_, index) => (
              <Skeleton key={index} className="h-72 w-full" />
            ))}
          </div>
        </div>
      ) : data ? (
        <>
          <section className="mt-4 flex flex-wrap items-start justify-between gap-3 border border-ink-100 bg-[#FFFDF8] px-4 py-3">
            <div className="flex min-w-0 items-start gap-2.5">
              <Target
                size={15}
                className="mt-0.5 shrink-0 text-beam-600"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="font-mono text-[8.5px] uppercase tracking-[0.16em] text-beam-700">
                  Leitura do horizonte
                </p>
                <p className="mt-1 max-w-[780px] text-[12.5px] leading-relaxed text-ink-700">
                  {data.headline}
                </p>
              </div>
            </div>
            <p className="shrink-0 font-mono text-[8.5px] uppercase tracking-[0.08em] text-ink-500">
              gerado {relativeTime(data.generatedAt)} · {formatNumber(data.horizonDays)} dias
            </p>
          </section>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Problemas previstos"
              value={
                <>
                  {formatNumber(totalCount)}
                  <span className="ml-1.5 text-[12px] font-medium text-ink-500">
                    {totalCount === 1 ? "previsto" : "previstos"}
                  </span>
                </>
              }
              hint={`${formatNumber(openCount)} em aberto · ${formatNumber(monitoringCount)} em monitoramento`}
              icon={<ListChecks size={15} className="text-ink-500" aria-hidden="true" />}
            />
            <StatCard
              label="Valor em jogo"
              value={formatBRL(data.summary.impactCents)}
              hint="Receita exposta na janela prevista"
              icon={<Wallet size={15} className="text-beam-600" aria-hidden="true" />}
            />
            <StatCard
              label="Problemas compostos"
              value={formatNumber(countOf("compound"))}
              hint="Evasão, cobrança e treino combinados"
              icon={<Layers size={15} className="text-brand-600" aria-hidden="true" />}
            />
            <StatCard
              label="Em aberto"
              value={formatNumber(openCount)}
              hint={openCount > 0 ? "Exigem ação nesta janela" : "Nada urgente agora"}
              icon={
                <TriangleAlert
                  size={15}
                  className={openCount > 0 ? "text-danger-500" : "text-ok-500"}
                  aria-hidden="true"
                />
              }
            />
          </div>

          <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-[20px] font-medium text-ink-900">
                Problemas no radar
              </h2>
              <p className="mt-1 max-w-[680px] text-[11.5px] leading-relaxed text-ink-500">
                {typeFilter === "all"
                  ? `${formatNumber(visibleProblems.length)} de ${formatNumber(totalCount)} ${
                      totalCount === 1 ? "problema previsto" : "problemas previstos"
                    }. Ordenados pela exposição financeira na janela.`
                  : `${formatNumber(visibleProblems.length)} ${
                      visibleProblems.length === 1 ? "problema" : "problemas"
                    } deste tipo no horizonte de ${formatNumber(horizon)} dias.`}
              </p>
            </div>
            {loading ? (
              <span className="inline-flex items-center gap-1.5 font-mono text-[8.5px] uppercase tracking-[0.1em] text-ink-500">
                <RefreshCw size={10} className="animate-spin" aria-hidden="true" />
                Atualizando
              </span>
            ) : null}
          </div>

          {visibleProblems.length === 0 ? (
            <div className="mt-3">
              <EmptyState
                icon={
                  problems.length === 0 ? (
                    <CircleCheckBig size={18} aria-hidden="true" />
                  ) : (
                    <CircleAlert size={18} aria-hidden="true" />
                  )
                }
                title={
                  problems.length === 0
                    ? "Nenhum problema previsto neste horizonte"
                    : "Nenhum problema deste tipo"
                }
                description={
                  problems.length === 0
                    ? "Nenhum sinal relevante apareceu na janela. Amplie o horizonte para antecipar movimentos mais distantes."
                    : "Troque o tipo ou amplie o horizonte para ver outros riscos previstos."
                }
                action={
                  problems.length === 0 && horizon !== 90 ? (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => setHorizon(90)}
                    >
                      Ver 90 dias
                    </button>
                  ) : typeFilter !== "all" ? (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => setTypeFilter("all")}
                    >
                      Ver todos os tipos
                    </button>
                  ) : null
                }
              />
            </div>
          ) : (
            <div className="mt-3 grid gap-3 xl:grid-cols-2" aria-busy={loading}>
              {visibleProblems.map((problem) => (
                <ProblemCard
                  key={problem.id}
                  problem={problem}
                  onOpen={() => {
                    if (problem.studentId) setOpenId(problem.studentId);
                  }}
                />
              ))}
            </div>
          )}
        </>
      ) : null}

      {openId ? (
        <StudentDrawer
          key={openId}
          studentId={openId}
          onClose={() => setOpenId(null)}
          onActionRegistered={() => reload()}
        />
      ) : null}
    </div>
  );
}
