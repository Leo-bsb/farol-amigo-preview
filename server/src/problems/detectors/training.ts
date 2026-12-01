import type { ProblemAction, ProblemEvidence } from "../../../../shared/contracts.js";
import { addDays, diffDays, formatBRL } from "../../lib/format.js";
import type {
  AssessmentSummary,
  DetectorContext,
  ProblemCandidate,
  ProblemDetector,
  StudentRecord,
  TrainingPlanSummary,
} from "../types.js";
import { impactItem, makeCandidate } from "../types.js";

interface Signal {
  code: string;
  label: string;
  detail: string;
  months: number;
  days: number;
  confidence: "high" | "medium";
  source: string;
}

function daysBetween(iso: string, reference: string): number {
  return Math.max(0, diffDays(iso, reference));
}

function planSignals(
  plan: TrainingPlanSummary | undefined,
  student: StudentRecord,
  ctx: DetectorContext,
): Signal[] {
  const signals: Signal[] = [];
  const reference = ctx.reference;
  const tenure = diffDays(student.joinedAt, reference);

  if (!plan) {
    if (tenure > 14) {
      signals.push({
        code: "plan_missing",
        label: "Sem plano de treino",
        detail: `Aluno ativo há ${tenure} dias sem plano registrado`,
        months: 3,
        days: 7,
        confidence: "high",
        source: "training_plans",
      });
    }
    return signals;
  }

  if (plan.status === "stale" || daysBetween(plan.updatedAt, reference) > 90) {
    const staleDays = daysBetween(plan.updatedAt, reference);
    signals.push({
      code: "plan_stale",
      label: "Plano desatualizado",
      detail: `Última atualização há ${staleDays} dias · ${plan.instructor}`,
      months: 3,
      days: 30,
      confidence: "high",
      source: "training_plans",
    });
  }

  if (plan.nextReviewAt && plan.nextReviewAt <= addDays(reference, 7)) {
    const delta = diffDays(reference, plan.nextReviewAt);
    signals.push({
      code: "plan_review_due",
      label: "Revisão do plano vencendo",
      detail:
        delta >= 0
          ? `Próxima revisão em ${delta} dias (${plan.nextReviewAt})`
          : `Revisão vencida há ${Math.abs(delta)} dias`,
      months: 2,
      days: 7,
      confidence: "medium",
      source: "training_plans",
    });
  }

  if (plan.prescribedSessionsPerWeek && plan.prescribedSessionsPerWeek > 0) {
    const expected = plan.prescribedSessionsPerWeek * 3;
    const actual = ctx.attendance21d.get(student.id) ?? 0;
    const ratio = expected > 0 ? actual / expected : 1;
    if (ratio < 0.6) {
      signals.push({
        code: "adherence_low",
        label: "Aderência abaixo do prescrito",
        detail: `${actual} de ${expected} sessões esperadas em 21 dias (${Math.round(ratio * 100)}%)`,
        months: 3,
        days: 30,
        confidence: "medium",
        source: "attendance",
      });
    }
  }

  const prev30 = ctx.attendancePrev30d.get(student.id) ?? 0;
  const recent30 = ctx.attendance30d.get(student.id) ?? 0;
  if (prev30 === 0 && recent30 > 0 && plan.updatedAt < addDays(reference, -30)) {
    signals.push({
      code: "post_pause_no_plan",
      label: "Retorno sem plano novo",
      detail: "Aluno voltou a frequentar após 30 dias sem atualização do plano",
      months: 3,
      days: 7,
      confidence: "high",
      source: "attendance",
    });
  }

  return signals;
}

function assessmentSignals(
  assessment: AssessmentSummary | undefined,
  student: StudentRecord,
  ctx: DetectorContext,
): Signal[] {
  const signals: Signal[] = [];
  const reference = ctx.reference;
  const tenure = diffDays(student.joinedAt, reference);

  if (!assessment) {
    if (tenure > 90) {
      signals.push({
        code: "assessment_missing",
        label: "Sem avaliação registrada",
        detail: `Aluno ativo há ${tenure} dias sem avaliação`,
        months: 2,
        days: 30,
        confidence: "high",
        source: "assessments",
      });
    }
    return signals;
  }

  const sinceAssessment = daysBetween(assessment.date, reference);
  if (sinceAssessment > 120) {
    signals.push({
      code: "assessment_overdue",
      label: "Avaliação vencida",
      detail: `Última avaliação há ${sinceAssessment} dias · ${
        assessment.professional ?? "sem profissional"
      }`,
      months: 2,
      days: 30,
      confidence: "high",
      source: "assessments",
    });
  } else {
    const nextDue = assessment.nextDueAt ?? addDays(assessment.date, 120);
    if (nextDue <= addDays(reference, 7)) {
      const delta = diffDays(reference, nextDue);
      signals.push({
        code: "assessment_due_soon",
        label: "Reavaliação chegando",
        detail:
          delta >= 0
            ? `Próxima avaliação em ${delta} dias (${nextDue})`
            : `Reavaliação vencida há ${Math.abs(delta)} dias`,
        months: 1,
        days: 7,
        confidence: "medium",
        source: "assessments",
      });
    }
  }

  const prev30 = ctx.attendancePrev30d.get(student.id) ?? 0;
  const recent30 = ctx.attendance30d.get(student.id) ?? 0;
  if (prev30 === 0 && recent30 > 0 && assessment.date < addDays(reference, -30)) {
    signals.push({
      code: "return_without_assessment",
      label: "Retorno sem reavaliação",
      detail: "Aluno voltou a frequentar após 30 dias sem avaliação nova",
      months: 3,
      days: 7,
      confidence: "high",
      source: "attendance",
    });
  }

  return signals;
}

const SIGNAL_ORDER = [
  "plan_missing",
  "plan_stale",
  "post_pause_no_plan",
  "adherence_low",
  "assessment_missing",
  "assessment_overdue",
  "return_without_assessment",
  "plan_review_due",
  "assessment_due_soon",
] as const;

function titleFor(student: StudentRecord, primary: Signal): string {
  switch (primary.code) {
    case "plan_missing":
      return `${student.name} está sem plano de treino ativo`;
    case "plan_stale":
      return `Plano de ${student.name} está vencido`;
    case "post_pause_no_plan":
      return `${student.name} voltou sem plano novo`;
    case "adherence_low":
      return `Aderência de ${student.name} está abaixo do prescrito`;
    case "assessment_missing":
      return `${student.name} está sem avaliação registrada`;
    case "assessment_overdue":
      return `Avaliação de ${student.name} está vencida`;
    case "return_without_assessment":
      return `${student.name} voltou sem reavaliação`;
    case "plan_review_due":
      return `Revisão do plano de ${student.name} está vencendo`;
    case "assessment_due_soon":
      return `Reavaliação de ${student.name} está vencendo`;
    default:
      return `${student.name} precisa de acompanhamento de treino`;
  }
}

function actionsFor(
  student: StudentRecord,
  primary: Signal,
  plan: TrainingPlanSummary | undefined,
  reference: string,
): ProblemAction[] {
  const owner = plan?.instructor ?? student.queueItem?.instructor ?? "Coordenação";
  const actions: ProblemAction[] = [
    {
      title:
        primary.code.startsWith("assessment") || primary.code.includes("assessment")
          ? "Agendar reavaliação com o profissional responsável"
          : "Revisar o plano de treino com o professor",
      owner,
      dueAt: addDays(reference, 2),
      kind: primary.code.startsWith("assessment") ? "review" : "training",
    },
    {
      title: "Registrar a atualização na ficha do aluno",
      owner,
      dueAt: addDays(reference, 7),
      kind: "review",
    },
  ];
  if (primary.code.includes("assessment")) {
    actions.push({
      title: "Confirmar presença na reavaliação",
      owner: "Recepção",
      dueAt: addDays(reference, 5),
      kind: "schedule",
    });
  }
  return actions;
}

/**
 * Treino e reavaliação: um problema por aluno, combinando plano e avaliação.
 * Alunos já cobertos pela retenção ficam no card de retenção para não duplicar
 * impacto; aqui entram os demais.
 */
export const trainingDetector: ProblemDetector = {
  id: "training",
  domain: "training",
  detect(ctx) {
    const candidates: ProblemCandidate[] = [];

    for (const student of ctx.students.values()) {
      if (ctx.claimedStudentIds.has(student.id)) continue;

      const plan = ctx.trainingPlans.get(student.id);
      const assessment = ctx.assessments.get(student.id);
      const signals = [
        ...planSignals(plan, student, ctx),
        ...assessmentSignals(assessment, student, ctx),
      ];
      if (signals.length === 0) continue;

      const primary =
        SIGNAL_ORDER.map((code) => signals.find((signal) => signal.code === code)).find(
          (signal): signal is Signal => signal !== undefined,
        ) ?? signals[0];
      if (!primary) continue;

      const months = Math.max(...signals.map((signal) => signal.months));
      const days = Math.min(...signals.map((signal) => signal.days));
      const impact = student.planValueCents * months;
      const evidence: ProblemEvidence[] = signals.map((signal) => ({
        code: signal.code,
        label: signal.label,
        detail: signal.detail,
        source: signal.source,
      }));

      candidates.push(
        makeCandidate({
          domain: "training",
          code: primary.code,
          type: "training",
          subject: { kind: "student", id: student.id, label: student.name },
          title: titleFor(student, primary),
          summary:
            signals.length > 1
              ? `${signals.length} sinais de acompanhamento: ${signals
                  .map((signal) => signal.label.toLowerCase())
                  .join(", ")}.`
              : primary.detail,
          windowDays: Math.max(1, days),
          confidence: signals.some((signal) => signal.confidence === "high")
            ? "high"
            : "medium",
          impactCents: impact,
          impactBreakdown:
            impact > 0
              ? [
                  impactItem(
                    "Risco de perda de acompanhamento",
                    impact,
                    `${months} mensalidades de ${formatBRL(student.planValueCents)}`,
                  ),
                ]
              : [],
          evidence,
          actions: actionsFor(student, primary, plan, ctx.reference),
          signals: signals.map((signal) => signal.code),
          studentId: student.id,
          student: student.queueItem,
        }),
      );
    }

    return candidates;
  },
};
