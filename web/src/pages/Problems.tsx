import { useState } from "react";
import type { Problem, ProblemDomain, ProblemType } from "@shared/contracts";
import {
  CalendarClock,
  CircleAlert,
  CircleCheckBig,
  Dumbbell,
  FileText,
  Layers,
  ListChecks,
  Lock,
  RefreshCw,
  Star,
  Target,
  TriangleAlert,
  UserMinus,
  UsersRound,
  Wallet,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { ProblemCard } from "@/components/ProblemCard";
import { SegmentedControl } from "@/components/SegmentedControl";
import { Skeleton } from "@/components/Skeleton";
import { StatCard } from "@/components/StatCard";
import { StudentDrawer } from "@/components/StudentDrawer";
import { errorMessage, getProblems, updateProblemState } from "@/lib/api";
import { useAsync, usePageTitle, useToast } from "@/lib/hooks";
import { formatBRL, formatNumber, relativeTime } from "@/lib/format";

type DomainFilter = "all" | ProblemDomain;
type TypeFilter = "all" | ProblemType;
type Horizon = 7 | 30 | 90;

const DOMAIN_ORDER: ProblemDomain[] = [
  "retention",
  "occupancy",
  "training",
  "team",
  "equipment",
  "receivables",
  "contracts",
  "reputation",
];

const DOMAIN_META: Record<ProblemDomain, { label: string; icon: LucideIcon }> = {
  retention: { label: "Retenção", icon: UserMinus },
  occupancy: { label: "Ocupação", icon: CalendarClock },
  training: { label: "Treino", icon: Dumbbell },
  team: { label: "Equipe", icon: UsersRound },
  equipment: { label: "Equipamentos", icon: Wrench },
  receivables: { label: "Recebíveis", icon: Wallet },
  contracts: { label: "Contratos", icon: FileText },
  reputation: { label: "Reputação", icon: Star },
};

const TYPE_FILTER_LABEL: Record<ProblemType, string> = {
  churn: "Evasão",
  payment: "Inadimplência",
  training: "Treino",
  compound: "Compostos",
  occupancy: "Ocupação",
  equipment: "Equipamentos",
  contracts: "Contratos",
  team: "Equipe",
};

/** Filtros de tipo que fazem sentido dentro da retenção. */
const RETENTION_TYPES: ProblemType[] = ["churn", "payment", "training", "compound"];

/**
 * Compatibilidade com respostas antigas (demo estática anterior ao motor
 * multi-domínio): deriva o domínio a partir do tipo quando o campo não veio.
 */
const TYPE_DOMAIN_FALLBACK: Partial<Record<ProblemType, ProblemDomain>> = {
  churn: "retention",
  payment: "retention",
  compound: "retention",
  training: "training",
  occupancy: "occupancy",
  equipment: "equipment",
  contracts: "contracts",
  team: "team",
};

function domainOf(problem: Problem): ProblemDomain {
  return problem.domain ?? TYPE_DOMAIN_FALLBACK[problem.type] ?? "retention";
}

function matchesType(problem: Problem, filter: TypeFilter): boolean {
  if (filter === "all") return true;
  if (filter === "compound") return problem.type === "compound";
  return problem.type === filter || (problem.signals ?? []).includes(filter);
}

export function Problems() {
  usePageTitle("Antecipação");
  const toast = useToast();
  const [horizon, setHorizon] = useState<Horizon>(7);
  const [domain, setDomain] = useState<DomainFilter>("all");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [busyProblemId, setBusyProblemId] = useState<string | null>(null);

  const { data, error, loading, reload } = useAsync(
    () => getProblems(horizon, domain === "all" ? undefined : domain),
    [horizon, domain],
  );

  const problems = data?.problems ?? [];
  const domainSummaries = data?.summary.byDomain ?? [];

  // Defesa para respostas antigas/sem filtro no servidor: o recorte por domínio
  // continua correto mesmo quando a API devolve a lista completa.
  const domainProblems =
    domain === "all" ? problems : problems.filter((problem) => domainOf(problem) === domain);

  const visibleProblems =
    typeFilter === "all"
      ? domainProblems
      : domainProblems.filter((problem) => matchesType(problem, typeFilter));

  const selectedDomainSummary =
    domain === "all" ? null : domainSummaries.find((item) => item.domain === domain);
  const totalCount = selectedDomainSummary?.count ?? data?.summary.total ?? problems.length;
  const openCount =
    domain === "all"
      ? (data?.summary.open ?? 0)
      : domainProblems.filter((problem) => problem.status === "open").length;
  const monitoringCount = Math.max(0, totalCount - openCount);
  const impactCents =
    selectedDomainSummary?.impactCents ?? data?.summary.impactCents ?? 0;

  const moduleOptions =
    data?.modules && data.modules.length > 0
      ? data.modules.map((module) => ({
          id: module.id,
          name: module.name,
          enabled: module.enabled,
          planLabel: module.planLabel,
          lockedReason: module.lockedReason,
        }))
      : DOMAIN_ORDER.map((id) => ({
          id,
          name: DOMAIN_META[id].label,
          enabled: true,
          planLabel: "",
          lockedReason: null,
        }));

  const activeDomainCount =
    domainSummaries.length > 0
      ? domainSummaries.filter((item) => item.count > 0).length
      : DOMAIN_ORDER.filter((id) => problems.some((problem) => domainOf(problem) === id)).length;

  const compoundCount =
    domain === "all"
      ? (data?.summary.byType.find((item) => item.type === "compound")?.count ??
        problems.filter((problem) => problem.type === "compound").length)
      : domainProblems.filter((problem) => problem.type === "compound").length;

  const selectedDomainLabel = domain === "all" ? null : DOMAIN_META[domain].label;

  // Tipo é filtro secundário: só faz sentido quando olhamos todos os domínios
  // ou apenas a retenção (Evasão, Inadimplência, Treino, Compostos).
  const showTypeFilter = domain === "all" || domain === "retention";
  const typeOptions: TypeFilter[] = showTypeFilter ? ["all", ...RETENTION_TYPES] : [];

  function countOf(filter: TypeFilter): number {
    return filter === "all"
      ? domainProblems.length
      : domainProblems.filter((problem) => matchesType(problem, filter)).length;
  }

  function domainCount(id: ProblemDomain): number {
    const summary = domainSummaries.find((item) => item.domain === id);
    if (summary) return summary.count;
    return problems.filter((problem) => domainOf(problem) === id).length;
  }

  function handleDomain(next: DomainFilter) {
    if (next === domain) return;
    setDomain(next);
    setTypeFilter("all");
  }

  function handleRefresh() {
    reload();
    toast.push("Buscando novas previsões do horizonte.", "info");
  }

  async function handleState(
    problem: Problem,
    status: "resolved" | "dismissed",
  ): Promise<void> {
    setBusyProblemId(problem.id);
    try {
      await updateProblemState(problem.id, { status });
      toast.push(
        status === "resolved" ? "Problema marcado como resolvido." : "Problema descartado.",
        "success",
      );
      reload();
    } catch (cause) {
      toast.push(errorMessage(cause), "error");
    } finally {
      setBusyProblemId(null);
    }
  }

  const domainEmpty = domain !== "all" && domainProblems.length === 0;
  const typeEmpty = !domainEmpty && domainProblems.length > 0 && visibleProblems.length === 0;
  const allEmpty = problems.length === 0;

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

      <div className="mt-5">
        <p className="mb-1.5 font-mono text-[8.5px] uppercase tracking-[0.14em] text-ink-500">
          Domínio
        </p>
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Filtrar problemas por domínio"
        >
          <button
            type="button"
            aria-pressed={domain === "all"}
            onClick={() => handleDomain("all")}
            className={
              domain === "all"
                ? "inline-flex h-7 items-center gap-1.5 border border-ink-900 bg-ink-900 px-2 font-mono text-[9.5px] uppercase tracking-[0.06em] text-[#FFFDF8] transition-colors"
                : "inline-flex h-7 items-center gap-1.5 border border-ink-200 bg-[#FFFDF8] px-2 font-mono text-[9.5px] uppercase tracking-[0.06em] text-ink-600 transition-colors hover:border-ink-300 hover:text-ink-900"
            }
          >
            Todos
            <span
              className={
                domain === "all"
                  ? "text-[9px] tabular-nums text-[#FFFDF8]/70"
                  : "text-[9px] tabular-nums text-ink-400"
              }
            >
              {formatNumber(totalCount)}
            </span>
          </button>

          {moduleOptions.map((option) => {
            const meta = DOMAIN_META[option.id];
            const Icon = meta.icon;
            const active = domain === option.id;

            if (!option.enabled) {
              const reason =
                option.lockedReason ??
                (option.planLabel
                  ? `Disponível no plano ${option.planLabel}.`
                  : "Módulo não incluído no plano atual.");
              return (
                <button
                  key={option.id}
                  type="button"
                  disabled
                  title={reason}
                  aria-label={`${option.name} — bloqueado. ${reason}`}
                  className="inline-flex h-7 cursor-not-allowed items-center gap-1.5 border border-dashed border-ink-200 bg-ink-50 px-2 font-mono text-[9.5px] uppercase tracking-[0.06em] text-ink-400"
                >
                  <Lock size={9} aria-hidden="true" />
                  {option.name}
                  <span className="border border-ink-200 bg-[#FFFDF8] px-1 text-[8px] tracking-[0.08em] text-ink-500">
                    Pro
                  </span>
                </button>
              );
            }

            const count = domainCount(option.id);
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={active}
                onClick={() => handleDomain(option.id)}
                title={meta.label}
                className={
                  active
                    ? "inline-flex h-7 items-center gap-1.5 border border-ink-900 bg-ink-900 px-2 font-mono text-[9.5px] uppercase tracking-[0.06em] text-[#FFFDF8] transition-colors"
                    : "inline-flex h-7 items-center gap-1.5 border border-ink-200 bg-[#FFFDF8] px-2 font-mono text-[9.5px] uppercase tracking-[0.06em] text-ink-600 transition-colors hover:border-ink-300 hover:text-ink-900"
                }
              >
                <Icon size={10} aria-hidden="true" />
                {option.name}
                <span
                  className={
                    active
                      ? "text-[9px] tabular-nums text-[#FFFDF8]/70"
                      : "text-[9px] tabular-nums text-ink-400"
                  }
                >
                  {formatNumber(count)}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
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
        {showTypeFilter ? (
          <div className="min-w-0 max-w-full">
            <p className="mb-1.5 font-mono text-[8.5px] uppercase tracking-[0.14em] text-ink-500">
              Tipo de problema
            </p>
            <SegmentedControl
              ariaLabel="Filtrar por tipo de problema"
              value={typeFilter}
              onChange={(value) => setTypeFilter(value as TypeFilter)}
              className="flex-wrap"
              options={typeOptions.map((value) => ({
                value,
                label: value === "all" ? "Todos" : TYPE_FILTER_LABEL[value],
                count: countOf(value),
              }))}
            />
          </div>
        ) : null}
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
              label="Problemas no radar"
              value={
                <>
                  {formatNumber(totalCount)}
                  <span className="ml-1.5 text-[12px] font-medium text-ink-500">
                    {totalCount === 1 ? "previsto" : "previstos"}
                  </span>
                </>
              }
              hint={`${formatNumber(openCount)} em aberto · ${formatNumber(activeDomainCount)} ${
                activeDomainCount === 1 ? "domínio com sinal" : "domínios com sinal"
              }`}
              icon={<ListChecks size={15} className="text-ink-500" aria-hidden="true" />}
            />
            <StatCard
              label="Valor em jogo"
              value={formatBRL(impactCents)}
              hint="Impacto estimado na janela prevista"
              icon={<Wallet size={15} className="text-beam-600" aria-hidden="true" />}
            />
            <StatCard
              label="Problemas compostos"
              value={formatNumber(compoundCount)}
              hint="Retenção: evasão, cobrança e treino no mesmo aluno"
              icon={<Layers size={15} className="text-brand-600" aria-hidden="true" />}
            />
            <StatCard
              label="Em aberto"
              value={formatNumber(openCount)}
              hint={
                openCount > 0
                  ? `${formatNumber(monitoringCount)} em monitoramento`
                  : "Nada urgente agora"
              }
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
                {selectedDomainLabel === null
                  ? `${formatNumber(visibleProblems.length)} de ${formatNumber(totalCount)} ${
                      totalCount === 1 ? "problema previsto" : "problemas previstos"
                    }${typeFilter === "all" ? " em todos os domínios" : ` com o filtro ${
                      TYPE_FILTER_LABEL[typeFilter]
                    }`}. Ordenados pela exposição financeira na janela.`
                  : `${formatNumber(visibleProblems.length)} ${
                      visibleProblems.length === 1 ? "problema" : "problemas"
                    } em ${selectedDomainLabel} no horizonte de ${formatNumber(horizon)} dias${
                      typeFilter === "all" ? "" : ` · filtro ${TYPE_FILTER_LABEL[typeFilter]}`
                    }.`}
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
                  domainEmpty || allEmpty ? (
                    <CircleCheckBig size={18} aria-hidden="true" />
                  ) : (
                    <CircleAlert size={18} aria-hidden="true" />
                  )
                }
                title={
                  domainEmpty
                    ? `Nenhum problema em ${selectedDomainLabel} neste horizonte`
                    : allEmpty
                      ? "Nenhum problema previsto neste horizonte"
                      : "Nenhum problema deste tipo"
                }
                description={
                  domainEmpty
                    ? "Este domínio não tem sinais na janela prevista. Veja os outros domínios ou amplie o horizonte."
                    : allEmpty
                      ? "Nenhum sinal relevante apareceu na janela. Amplie o horizonte para antecipar movimentos mais distantes."
                      : "Troque o tipo ou amplie o horizonte para ver outros riscos previstos."
                }
                action={
                  domainEmpty ? (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => handleDomain("all")}
                    >
                      Ver todos os domínios
                    </button>
                  ) : allEmpty && horizon !== 90 ? (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => setHorizon(90)}
                    >
                      Ver 90 dias
                    </button>
                  ) : typeEmpty ? (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => setTypeFilter("all")}
                    >
                      Limpar filtro de tipo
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
                  busy={busyProblemId === problem.id}
                  onOpen={() => {
                    if (problem.studentId) setOpenId(problem.studentId);
                  }}
                  onStateChange={(status) => {
                    void handleState(problem, status);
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
