import type {
  Problem,
  ProblemActionKind,
  ProblemConfidence,
  ProblemType,
} from "@shared/contracts";
import {
  CalendarClock,
  ChevronRight,
  CircleAlert,
  Dumbbell,
  Eye,
  Layers,
  UserMinus,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { RiskBadge } from "@/components/RiskBadge";
import { ScoreRing } from "@/components/ScoreRing";
import { formatBRL, formatDateShort, formatDayMonth, formatPoints } from "@/lib/format";

interface ProblemCardProps {
  problem: Problem;
  onOpen: () => void;
}

const TYPE_META: Record<
  ProblemType,
  { icon: LucideIcon; badge: string; iconWrap: string }
> = {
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
};

const ACTION_KIND_LABEL: Record<ProblemActionKind, string> = {
  contact: "Contato",
  payment: "Cobrança",
  training: "Treino",
  review: "Revisão",
};

export function ProblemCard({ problem, onOpen }: ProblemCardProps) {
  const meta = TYPE_META[problem.type];
  const Icon = meta.icon;
  const student = problem.student;
  const statusOpen = problem.status === "open";
  const evidence = problem.evidence.slice(0, 4);
  const hiddenEvidence = Math.max(0, problem.evidence.length - evidence.length);

  return (
    <article
      aria-labelledby={`problem-${problem.id}`}
      className="flex h-full flex-col border border-ink-100 bg-[#FFFDF8] p-4"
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
            <span
              className={`inline-flex items-center border px-1.5 py-[3px] font-mono text-[9px] uppercase tracking-[0.1em] ${meta.badge}`}
            >
              {problem.typeLabel}
            </span>
            {student ? <RiskBadge band={student.riskBand} /> : null}
            <span
              className={
                statusOpen
                  ? "inline-flex items-center gap-1 border border-beam-500/40 bg-beam-100 px-1.5 py-[2px] font-mono text-[8.5px] uppercase tracking-[0.1em] text-beam-700"
                  : "inline-flex items-center gap-1 border border-ink-200 bg-ink-50 px-1.5 py-[2px] font-mono text-[8.5px] uppercase tracking-[0.1em] text-ink-600"
              }
            >
              {statusOpen ? (
                <CircleAlert size={9} aria-hidden="true" />
              ) : (
                <Eye size={9} aria-hidden="true" />
              )}
              {statusOpen ? "Em aberto" : "Monitorando"}
            </span>
          </div>

          <h3
            id={`problem-${problem.id}`}
            className="mt-1.5 font-display text-[17px] font-medium leading-tight tracking-[-0.01em] text-ink-900"
          >
            {problem.title}
          </h3>

          <p className="mt-1 truncate text-[11px] text-ink-500">
            {SUBJECT_KIND_LABEL[problem.subject.kind]} · {problem.subject.label}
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

      <div className="mt-3 border-t border-ink-100 pt-3">
        <p className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-ink-500">
          Evidências
        </p>
        {evidence.length > 0 ? (
          <ul className="mt-1.5 space-y-1">
            {evidence.map((item) => (
              <li
                key={item.code}
                className="flex items-baseline justify-between gap-3 text-[11px] leading-snug"
              >
                <span className="min-w-0">
                  <span className="font-medium text-ink-800">{item.label}</span>
                  <span className="text-ink-500"> · {item.detail}</span>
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
        {problem.actions.length > 0 ? (
          <ul className="mt-1.5 space-y-1.5">
            {problem.actions.map((action, index) => (
              <li
                key={`${action.title}-${index}`}
                className="flex items-start justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-[11.5px] leading-snug text-ink-800">{action.title}</p>
                  <p className="mt-0.5 font-mono text-[8.5px] uppercase tracking-[0.06em] text-ink-500">
                    {action.owner} · {ACTION_KIND_LABEL[action.kind]}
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

      {problem.studentId ? (
        <div className="mt-auto pt-3">
          <button
            type="button"
            onClick={onOpen}
            className="inline-flex items-center gap-1 self-start font-mono text-[9px] uppercase tracking-[0.1em] text-ink-500 transition-colors hover:text-ink-900"
            aria-label={`Abrir ficha de ${problem.subject.label}`}
          >
            Abrir ficha
            <ChevronRight size={10} aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </article>
  );
}
