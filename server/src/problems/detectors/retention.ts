import type {
  ProblemAction,
  ProblemConfidence,
  ProblemEvidence,
  ProblemType,
  QueueItem,
} from "../../../../shared/contracts.js";
import {
  addDays,
  diffDays,
  formatBRL,
  formatDateBR,
  todayISO,
} from "../../lib/format.js";
import type {
  PaymentAggregate,
  ProblemCandidate,
  ProblemDetector,
  TrainingPlanSummary,
} from "../types.js";
import { impactItem, makeCandidate, TYPE_LABELS } from "../types.js";

interface TrainingSignal {
  updatedAt: string | null;
  status: "active" | "stale" | "missing";
  instructor: string | null;
}

function daysBetween(iso: string, reference = todayISO()): number {
  return Math.max(0, diffDays(iso, reference));
}

function confidenceFor(
  signals: number,
  churnBand?: "high" | "mid" | "low",
): ProblemConfidence {
  if (signals >= 2) return "high";
  if (churnBand === "high") return "high";
  if (churnBand === "mid") return "medium";
  return "medium";
}

function problemActions(
  student: QueueItem | null,
  types: Set<ProblemType>,
  training?: TrainingSignal | null,
): ProblemAction[] {
  const actions: ProblemAction[] = [];
  const owner = student?.instructor ?? "Coordenação";
  const reference = todayISO();

  if (types.has("churn") && student) {
    actions.push({
      title: student.outreach.nextStep,
      owner: "Gestor",
      dueAt: addDays(reference, 2),
      kind: "contact",
    });
  }

  if (types.has("payment")) {
    actions.push({
      title: "Negociar acordo de pagamento com data realista",
      owner: "Financeiro",
      dueAt: addDays(reference, 2),
      kind: "payment",
    });
    actions.push({
      title: "Confirmar pagamento ou renegociação",
      owner: "Financeiro",
      dueAt: addDays(reference, 7),
      kind: "payment",
    });
  }

  if (types.has("training")) {
    actions.push({
      title: `Revisar treino com ${training?.instructor ?? owner}`,
      owner,
      dueAt: addDays(reference, 2),
      kind: "training",
    });
    actions.push({
      title: "Dar feedback de progresso ao aluno",
      owner,
      dueAt: addDays(reference, 5),
      kind: "training",
    });
  }

  if (types.has("compound") && student) {
    actions.push({
      title: "Fazer uma conversa única resolvendo os sinais combinados",
      owner: "Gestor",
      dueAt: addDays(reference, 1),
      kind: "review",
    });
  }

  const seen = new Set<string>();
  return actions
    .filter((action) => {
      const key = `${action.kind}:${action.title}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 4);
}

function paymentEvidence(signal: PaymentAggregate): ProblemEvidence {
  return {
    code: "payment_open",
    label: "Mensalidade em aberto",
    detail: `${signal.count} ${signal.count === 1 ? "parcela" : "parcelas"} · ${formatBRL(
      signal.totalCents,
    )} · desde ${formatDateBR(signal.oldestDueDate)}`,
    source: "payments",
  };
}

function trainingEvidence(signal: TrainingSignal): ProblemEvidence {
  if (signal.status === "missing" || !signal.updatedAt) {
    return {
      code: "training_missing",
      label: "Sem treino ativo",
      detail: "Nenhuma planilha de treino registrada para o aluno",
      source: "training_plans",
    };
  }
  const days = daysBetween(signal.updatedAt);
  return {
    code: "training_stale",
    label: "Treino desatualizado",
    detail: `Última atualização há ${days} dias · ${signal.instructor ?? "sem responsável"}`,
    source: "training_plans",
  };
}

function trainingDays(signal: TrainingSignal): number {
  if (signal.status === "missing" || !signal.updatedAt) return 7;
  return Math.max(7, Math.min(45, daysBetween(signal.updatedAt)));
}

function trainingTitle(name: string, signal: TrainingSignal): string {
  if (signal.status === "missing" || !signal.updatedAt) {
    return `${name} está sem treino ativo`;
  }
  return `Treino de ${name} está vencido há ${daysBetween(signal.updatedAt)} dias`;
}

function trainingSignalFor(plan: TrainingPlanSummary | undefined, reference: string): TrainingSignal | null {
  if (!plan) return { updatedAt: null, status: "missing", instructor: null };
  const cutoff = addDays(reference, -21);
  if (plan.status === "active" && plan.updatedAt >= cutoff) return null;
  return {
    updatedAt: plan.updatedAt,
    status: "stale",
    instructor: plan.instructor,
  };
}

function retentionCandidate(input: {
  studentId: string;
  studentName: string;
  student: QueueItem | null;
  types: Set<ProblemType>;
  evidence: ProblemEvidence[];
  impactCents: number;
  breakdown: ReturnType<typeof impactItem>[];
  days: number;
  churnBand?: "high" | "mid" | "low";
  title: string;
  summary: string;
  training?: TrainingSignal | null;
  code: string;
}): ProblemCandidate {
  const types = [...input.types];
  const primary: ProblemType =
    types.length > 1 ? "compound" : (types[0] ?? "churn");

  return makeCandidate({
    domain: "retention",
    code: input.code,
    type: primary,
    typeLabel: TYPE_LABELS[primary],
    subject: {
      kind: "student",
      id: input.studentId,
      label: input.studentName,
    },
    title: input.title,
    summary: input.summary,
    windowDays: input.days,
    confidence: confidenceFor(types.length, input.churnBand),
    impactCents: input.impactCents,
    impactBreakdown: input.breakdown,
    evidence: input.evidence,
    actions: problemActions(input.student, input.types, input.training),
    signals: types,
    studentId: input.studentId,
    student: input.student,
  });
}

function retentionCode(types: Set<ProblemType>): string {
  if (types.size > 1) return "compound";
  if (types.has("payment")) return "payment_overdue";
  if (types.has("training")) return "training_stale";
  return "churn_high";
}

/**
 * Detector de retenção: mantém o comportamento anterior (fila de risco,
 * inadimplência fora da fila e treino vencido fora da fila), agora com
 * domínio, código e breakdown de impacto explícitos.
 */
export const retentionDetector: ProblemDetector = {
  id: "retention",
  domain: "retention",
  detect(ctx) {
    const candidates: ProblemCandidate[] = [];

    for (const student of ctx.queue) {
      const payment = ctx.payments.openByStudent.get(student.id);
      const training = trainingSignalFor(
        ctx.trainingPlans.get(student.id),
        ctx.reference,
      );
      const types = new Set<ProblemType>(["churn"]);
      const evidence: ProblemEvidence[] = [];
      const breakdown = [];

      if (payment) {
        types.add("payment");
        evidence.push(paymentEvidence(payment));
      }
      if (training) {
        types.add("training");
        evidence.push(trainingEvidence(training));
      }

      for (const reason of student.reasons.slice(0, 3)) {
        if (payment && reason.code === "payment") continue;
        evidence.push({
          code: reason.code,
          label: reason.label,
          detail: reason.detail,
          points: reason.points,
          source: "risk_score",
        });
      }

      const churnDays = student.riskBand === "high" ? 7 : 30;
      const days = Math.min(
        churnDays,
        payment ? 7 : 99,
        training ? trainingDays(training) : 99,
      );
      const impact = student.valueAtRiskCents + (payment?.totalCents ?? 0);
      const multiplier = student.riskBand === "high" ? 3 : student.riskBand === "mid" ? 2 : 1;
      breakdown.push(
        impactItem(
          "Valor em risco projetado",
          student.valueAtRiskCents,
          `${multiplier} ${multiplier === 1 ? "mensalidade" : "mensalidades"} de ${formatBRL(
            student.planValueCents,
          )}`,
        ),
      );
      if (payment) {
        breakdown.push(
          impactItem(
            "Parcelas vencidas",
            payment.totalCents,
            `${payment.count} ${payment.count === 1 ? "parcela em aberto" : "parcelas em aberto"} desde ${formatDateBR(
              payment.oldestDueDate,
            )}`,
          ),
        );
      }

      const summaryParts = [
        student.topReason.label,
        payment ? "mensalidade em aberto" : null,
        training ? "treino vencido" : null,
      ].filter(Boolean);

      candidates.push(
        retentionCandidate({
          studentId: student.id,
          studentName: student.name,
          student,
          types,
          evidence,
          impactCents: impact,
          breakdown,
          days,
          churnBand: student.riskBand,
          title:
            types.size > 1
              ? `${student.name}: ${types.size} sinais pedem ação`
              : `${student.name} pode cancelar em até ${churnDays} dias`,
          summary: `${summaryParts.join(" + ")}. ${formatBRL(impact)} em jogo.`,
          training,
          code: retentionCode(types),
        }),
      );
    }

    const queueIds = new Set(ctx.queue.map((student) => student.id));

    /* Inadimplência fora da fila de risco. */
    const paymentCandidates = [...ctx.payments.openByStudent.values()]
      .filter((payment) => !queueIds.has(payment.studentId))
      .sort((a, b) => b.totalCents - a.totalCents || a.oldestDueDate.localeCompare(b.oldestDueDate))
      .slice(0, 20);

    for (const payment of paymentCandidates) {
      const student = ctx.students.get(payment.studentId);
      if (!student) continue;
      candidates.push(
        retentionCandidate({
          studentId: student.id,
          studentName: student.name,
          student: null,
          types: new Set<ProblemType>(["payment"]),
          evidence: [paymentEvidence(payment)],
          impactCents: payment.totalCents,
          breakdown: [
            impactItem(
              "Parcelas vencidas",
              payment.totalCents,
              `${payment.count} ${payment.count === 1 ? "parcela" : "parcelas"} em aberto desde ${formatDateBR(
                payment.oldestDueDate,
              )}`,
            ),
          ],
          days: 7,
          title: `${student.name} está com parcelas em aberto`,
          summary: `${payment.count} parcela(s) · ${formatBRL(payment.totalCents)} em atraso.`,
          code: "payment_overdue",
        }),
      );
    }

    /* Treino vencido/ausente fora da fila de risco. */
    const trainingCandidates = [...ctx.students.values()]
      .filter((student) => {
        if (queueIds.has(student.id)) return false;
        return trainingSignalFor(ctx.trainingPlans.get(student.id), ctx.reference) !== null;
      })
      .sort((a, b) => {
        const planA = ctx.trainingPlans.get(a.id);
        const planB = ctx.trainingPlans.get(b.id);
        if (!planA && planB) return -1;
        if (planA && !planB) return 1;
        return (planA?.updatedAt ?? "").localeCompare(planB?.updatedAt ?? "");
      })
      .slice(0, 20);

    for (const student of trainingCandidates) {
      const training = trainingSignalFor(
        ctx.trainingPlans.get(student.id),
        ctx.reference,
      );
      if (!training) continue;
      candidates.push(
        retentionCandidate({
          studentId: student.id,
          studentName: student.name,
          student: null,
          types: new Set<ProblemType>(["training"]),
          evidence: [trainingEvidence(training)],
          impactCents: student.planValueCents,
          breakdown: [
            impactItem(
              "Percepção de valor",
              student.planValueCents,
              `1 mensalidade de ${formatBRL(student.planValueCents)}`,
            ),
          ],
          days: trainingDays(training),
          title: trainingTitle(student.name, training),
          summary: "Treino sem atualização; risco de queda de percepção de valor.",
          training,
          code: "training_stale",
        }),
      );
    }

    return candidates;
  },
};
