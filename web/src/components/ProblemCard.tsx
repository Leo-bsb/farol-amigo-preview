import type {
  Problem,
  ProblemActionKind,
  ProblemConfidence,
  ProblemDomain,
  ProblemStatus,
  ProblemType,
} from "@shared/contracts";
import {
  CalendarClock,
  CalendarDays,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Clock,
  Dumbbell,
  Eye,
  EyeOff,
  FileText,
  Layers,
  Star,
  UserMinus,
  UserRound,
  UsersRound,
  Wallet,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { RiskBadge } from "@/components/RiskBadge";
import { ScoreRing } from "@/components/ScoreRing";
import { formatBRL, formatDateShort, formatDayMonth, formatPoints } from "@/lib/format";

interface ProblemCardProps {
  problem: Problem;
  onOpen: () => void;
  onStateChange?: (status: "resolved" | "dismissed") => void;
  busy?: boolean;
}

interface VisualMeta {
  icon: LucideIcon;
  badge: string;
  iconWrap: string;
}

const DOMAIN_META: Record<ProblemDomain, VisualMeta & { label: string }> = {
  retention: {
    label: "Retenção",
    icon: UserMinus,
    badge: "border-danger-500/30 bg-danger-50 text-danger-700",
    iconWrap: "border-danger-500/25 bg-danger-50 text-danger-700",
  },
  occupancy: {
    label: "Ocupação",
    icon: CalendarClock,
    badge: "border-beam-500/30 bg-beam-100 text-beam-700",
    iconWrap: "border-beam-500/25 bg-beam-100 text-beam-700",
  },
  training: {
    label: "Treino",
    icon: Dumbbell,
    badge: "border-brand-200 bg-brand-50 text-brand-700",
    iconWrap: "border-brand-200 bg-brand-50 text-brand-700",
  },
  team: {
    label: "Equipe",
    icon: UsersRound,
    badge: "border-brand-200 bg-brand-50 text-brand-700",
    iconWrap: "border-brand-200 bg-brand-50 text-brand-700",
  },
  equipment: {
    label: "Equipamentos",
    icon: Wrench,
    badge: "border-ink-200 bg-ink-50 text-ink-700",
    iconWrap: "border-ink-200 bg-ink-50 text-ink-700",
  },
  receivables: {
    label: "Recebíveis",
    icon: Wallet,
    badge: "border-warn-500/30 bg-warn-50 text-warn-700",
    iconWrap: "border-warn-500/25 bg-warn-50 text-warn-700",
  },
  contracts: {
    label: "Contratos",
    icon: FileText,
    badge: "border-ink-200 bg-ink-50 text-ink-700",
    iconWrap: "border-ink-200 bg-ink-50 text-ink-700",
  },
  reputation: {
    label: "Reputação",
    icon: Star,
    badge: "border-beam-500/30 bg-beam-100 text-beam-700",
    iconWrap: "border-beam-500/25 bg-beam-100 text-beam-700",
  },
};

/** Fallback para respostas antigas, quando o domínio ainda não vinha do servidor. */
const TYPE_META: Record<ProblemType, VisualMeta> = {
  churn: {
    icon: UserMinus,
    badge: "border-danger-500/30 bg-danger-50 text-danger-700",
    iconWrap: "border-danger-500/25 bg-danger-50 text-danger-700",
  },
  payment: {
    icon: Wallet,
    badge: "border-warn-500/30 bg-warn-50 text-warn-700",
    iconWrap: "border-warn-500/25 bg-warn-50 text-warn-700",
  },
  training: {
    icon: Dumbbell,
    badge: "border-brand-200 bg-brand-50 text-brand-700",
    iconWrap: "border-brand-200 bg-brand-50 text-brand-700",
  },
  compound: {
    icon: Layers,
    badge: "border-ink-200 bg-ink-50 text-ink-700",
    iconWrap: "border-ink-200 bg-ink-50 text-ink-600",
  },
  occupancy: DOMAIN_META.occupancy,
  equipment: DOMAIN_META.equipment,
  contracts: DOMAIN_META.contracts,
  team: DOMAIN_META.team,
};

const STATUS_META: Record<
  ProblemStatus,
  { label: string; className: string; icon: LucideIcon }
> = {
  open: {
    label: "Em aberto",
    className: "border-danger-500/30 bg-danger-50 text-danger-700",
    icon: CircleAlert,
  },
  monitoring: {
    label: "Monitorando",
    className: "border-ink-200 bg-ink-50 text-ink-600",
    icon: Eye,
  },
  in_progress: {
    label: "Em andamento",
    className: "border-beam-500/40 bg-beam-100 text-beam-700",
    icon: Clock,
  },
  resolved: {
    label: "Resolvido",
    className: "border-ok-500/25 bg-ok-50 text-ok-700",
    icon: CircleCheck,
  },
  dismissed: {
    label: "Descartado",
    className: "border-ink-200 bg-ink-50 text-ink-400",
    icon: EyeOff,
  },
};

const CONFIDENCE_LABEL: Record<ProblemConfidence, string> = {
  low: "baixa",
  medium: "média",
  high: "alta",
};

const SUBJECT_KIND_LABEL: Record<Problem["subject"]["kind"], string> = {
  student: "Aluno",
  class: "Turma",
  unit: "Unidade",
  asset: "Ativo",
  contract: "Contrato",
  employee: "Colaborador",
};

const SUBJECT_CTA_LABEL: Record<Problem["subject"]["kind"], string> = {
  student: "Abrir ficha",
  class: "Abrir turma",
  unit: "Abrir unidade",
  asset: "Abrir ativo",
  contract: "Abrir contrato",
  employee: "Abrir colaborador",
};

const ACTION_KIND_LABEL: Record<ProblemActionKind, string> = {
  contact: "Contato",
  payment: "Cobrança",
  training: "Treino",
  review: "Revisão",
  maintenance: "Manutenção",
  schedule: "Agendamento",
  renegotiate: "Renegociação",
  assign: "Atribuição",
  inspect: "Inspeção",
};

export function ProblemCard({
  problem,
  onOpen,
  onStateChange,
  busy = false,
}: ProblemCardProps) {
  const meta = DOMAIN_META[problem.domain] ?? TYPE_META[problem.type] ?? TYPE_META.churn;
  const Icon = meta.icon;
  const hasDomain = Boolean(problem.domain && DOMAIN_META[problem.domain]);
  const domainLabel = DOMAIN_META[problem.domain]?.label ?? problem.typeLabel;
  // Em domínios operacionais o typeLabel repete o domínio; evita badge duplicado.
  const showTypeLabel =
    !hasDomain ||
    problem.domain === "retention" ||
    problem.domain === "training" ||
    problem.domain === "receivables";
  const status = STATUS_META[problem.status] ?? STATUS_META.open;
  const StatusIcon = status.icon;
  const student = problem.student;
  const breakdown = problem.impactBreakdown ?? [];
  const actions = problem.actions ?? [];
  const evidence = (problem.evidence ?? []).slice(0, 4);
  const hiddenEvidence = Math.max(0, (problem.evidence ?? []).length - evidence.length);
  const subjectHref = problem.studentId ? null : problem.subject.href ?? null;
  const ctaLabel = problem.studentId
    ? SUBJECT_CTA_LABEL.student
    : subjectHref
      ? SUBJECT_CTA_LABEL[problem.subject.kind]
      : null;

  return (
    <article
      aria-labelledby={`problem-${problem.id}`}
      className="flex h-full min-w-0 flex-col border border-ink-100 bg-[#FFFDF8] p-4"
    >
      <header className="flex items-start gap-3">
        {student ? (
          <ScoreRing
            score={student.riskScore}
            band={student.riskBand}
            size={40}
            className="mt-0.5"
          />
        ) : (
          <span
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[4px] border ${meta.iconWrap}`}
            aria-hidden="true"
          >
            <Icon size={16} />
          </span>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {hasDomain ? (
              <span
                className={`inline-flex items-center gap-1 border px-1.5 py-[3px] font-mono text-[9px] uppercase tracking-[0.1em] ${meta.badge}`}
              >
                <Icon size={9} aria-hidden="true" />
                {domainLabel}
              </span>
            ) : null}
            {showTypeLabel ? (
              <span
                className={`inline-flex items-center border px-1.5 py-[3px] font-mono text-[9px] uppercase tracking-[0.1em] ${
                  hasDomain
                    ? "border-ink-200 bg-transparent text-ink-600"
                    : meta.badge
                }`}
              >
                {problem.typeLabel}
              </span>
            ) : null}
            {student ? <RiskBadge band={student.riskBand} /> : null}
            <span
              className={`inline-flex items-center gap-1 border px-1.5 py-[2px] font-mono text-[8.5px] uppercase tracking-[0.1em] ${status.className}`}
            >
              <StatusIcon size={9} aria-hidden="true" />
              {status.label}
            </span>
          </div>

          <h3
            id={`problem-${problem.id}`}
            className="mt-1.5 font-display text-[17px] font-medium leading-tight tracking-[-0.01em] text-ink-900"
          >
            {problem.title}
          </h3>

          <p className="mt-1 truncate text-[11px] text-ink-500">
            {SUBJECT_KIND_LABEL[problem.subject.kind] ?? "Item"} · {problem.subject.label}
            {student ? ` · ${student.planName} · ${formatBRL(student.planValueCents)}/mês` : ""}
          </p>
        </div>

        <div className="shrink-0 pl-1 text-right">
          <p className="font-display text-[17px] font-medium leading-none text-beam-700 tabular-nums">
            {formatBRL(problem.impactCents)}
          </p>
          <p className="mt-1.5 font-mono text-[8px] uppercase tracking-[0.12em] text-ink-500">
            impacto
          </p>
        </div>
      </header>

      <p className="mt-2.5 text-[12px] leading-relaxed text-ink-600">{problem.summary}</p>

      {breakdown.length > 0 ? (
        <details className="mt-2">
          <summary className="cursor-pointer font-mono text-[8.5px] uppercase tracking-[0.08em] text-ink-500 hover:text-ink-800">
            Composição do impacto ({breakdown.length})
          </summary>
          <ul className="mt-1.5 space-y-1 border-l border-ink-100 pl-2.5">
            {breakdown.map((item, index) => (
              <li
                key={`${item.label}-${index}`}
                className="flex items-baseline justify-between gap-3 text-[10.5px] leading-snug"
              >
                <span className="min-w-0 text-ink-600">
                  <span className="font-medium text-ink-800">{item.label}</span>
                  {" · "}
                  {item.method}
                </span>
                <span className="shrink-0 font-mono text-[9px] text-beam-700 tabular-nums">
                  {formatBRL(item.cents)}
                </span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[8.5px] uppercase tracking-[0.08em] text-ink-500">
        <span
          className="inline-flex items-center gap-1"
          title={`${formatDayMonth(problem.predictedWindow.start)} a ${formatDayMonth(
            problem.predictedWindow.end,
          )}`}
        >
          <CalendarClock size={10} aria-hidden="true" />
          {problem.predictedWindow.label}
        </span>
        <span className="text-ink-300" aria-hidden="true">
          ·
        </span>
        <span className="tabular-nums">{problem.predictedWindow.days} dias</span>
        <span className="text-ink-300" aria-hidden="true">
          ·
        </span>
        <span>Confiança {CONFIDENCE_LABEL[problem.confidence]}</span>
      </div>

      {problem.owner || problem.dueAt ? (
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[8.5px] uppercase tracking-[0.08em] text-ink-500">
          {problem.owner ? (
            <span className="inline-flex min-w-0 items-center gap-1">
              <UserRound size={10} aria-hidden="true" />
              <span className="truncate">{problem.owner}</span>
            </span>
          ) : null}
          {problem.owner && problem.dueAt ? (
            <span className="text-ink-300" aria-hidden="true">
              ·
            </span>
          ) : null}
          {problem.dueAt ? (
            <span
              className="inline-flex items-center gap-1"
              title={`Prazo: ${formatDateShort(problem.dueAt)}`}
            >
              <CalendarDays size={10} aria-hidden="true" />
              até {formatDateShort(problem.dueAt)}
            </span>
          ) : null}
        </div>
      ) : null}

      <div className="mt-3 border-t border-ink-100 pt-3">
        <p className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-ink-500">
          Evidências
        </p>
        {evidence.length > 0 ? (
          <ul className="mt-1.5 space-y-1">
            {evidence.map((item, index) => (
              <li
                key={`${item.code}-${index}`}
                className="flex items-baseline justify-between gap-3 text-[11px] leading-snug"
              >
                <span className="min-w-0">
                  <span className="font-medium text-ink-800">{item.label}</span>
                  <span className="text-ink-500"> · {item.detail}</span>
                  {item.source ? (
                    <span
                      className="ml-1 font-mono text-[8px] uppercase tracking-[0.04em] text-ink-400"
                      title={`Fonte: ${item.source}`}
                    >
                      ({item.source})
                    </span>
                  ) : null}
                </span>
                {typeof item.points === "number" ? (
                  <span className="shrink-0 font-mono text-[9px] uppercase tracking-[0.04em] text-beam-700 tabular-nums">
                    {formatPoints(item.points)}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1.5 text-[11px] text-ink-500">Sem evidências detalhadas.</p>
        )}
        {hiddenEvidence > 0 ? (
          <p className="mt-1 font-mono text-[8.5px] uppercase tracking-[0.08em] text-ink-500">
            + {hiddenEvidence} {hiddenEvidence === 1 ? "sinal" : "sinais"}
          </p>
        ) : null}
      </div>

      <div className="mt-3 border-t border-ink-100 pt-3">
        <p className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-ink-500">
          O que fazer
        </p>
        {actions.length > 0 ? (
          <ul className="mt-1.5 space-y-1.5">
            {actions.map((action, index) => (
              <li
                key={`${action.title}-${index}`}
                className="flex items-start justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-[11.5px] leading-snug text-ink-800">{action.title}</p>
                  <p className="mt-0.5 font-mono text-[8.5px] uppercase tracking-[0.06em] text-ink-500">
                    {action.owner} · {ACTION_KIND_LABEL[action.kind] ?? action.kind}
                  </p>
                </div>
                <span
                  className="shrink-0 font-mono text-[9px] text-ink-600 tabular-nums"
                  title={`Prazo: ${formatDateShort(action.dueAt)}`}
                >
                  {formatDateShort(action.dueAt)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1.5 text-[11px] text-ink-500">Nenhuma ação sugerida.</p>
        )}
      </div>

      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-3">
        <div>
          {ctaLabel ? (
            problem.studentId ? (
              <button
                type="button"
                onClick={onOpen}
                className="inline-flex items-center gap-1 self-start font-mono text-[9px] uppercase tracking-[0.1em] text-ink-500 transition-colors hover:text-ink-900"
                aria-label={`Abrir ficha de ${problem.subject.label}`}
              >
                {ctaLabel}
                <ChevronRight size={10} aria-hidden="true" />
              </button>
            ) : subjectHref ? (
              <a
                href={subjectHref}
                className="inline-flex items-center gap-1 self-start font-mono text-[9px] uppercase tracking-[0.1em] text-ink-500 transition-colors hover:text-ink-900"
                aria-label={`${ctaLabel}: ${problem.subject.label}`}
              >
                {ctaLabel}
                <ChevronRight size={10} aria-hidden="true" />
              </a>
            ) : null
          ) : null}
        </div>
        {onStateChange ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => onStateChange("resolved")}
              className="border border-ok-500/30 bg-ok-50 px-2 py-1 font-mono text-[8.5px] uppercase tracking-[0.08em] text-ok-700 transition-colors hover:border-ok-500/60 disabled:opacity-50"
            >
              Resolver
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onStateChange("dismissed")}
              className="border border-ink-200 bg-transparent px-2 py-1 font-mono text-[8.5px] uppercase tracking-[0.08em] text-ink-500 transition-colors hover:border-ink-300 hover:text-ink-800 disabled:opacity-50"
            >
              Descartar
            </button>
          </div>
        ) : null}
      </div>
    </article>
  );
}
