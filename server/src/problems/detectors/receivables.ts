import type { ProblemAction, ProblemEvidence } from "../../../../shared/contracts.js";
import {
  addDays,
  diffDays,
  formatBRL,
  formatDateBR,
} from "../../lib/format.js";
import type {
  DetectorContext,
  ProblemCandidate,
  ProblemDetector,
  StudentRecord,
} from "../types.js";
import { impactItem, makeCandidate } from "../types.js";

interface Signal {
  code: string;
  label: string;
  detail: string;
  days: number;
  confidence: "high" | "medium";
  source: string;
  impactCents: number;
  impactLabel: string;
  impactMethod: string;
  cash: boolean;
}

const SIGNAL_ORDER = [
  "chargeback",
  "card_failed",
  "payment_overdue",
  "renegotiation_broken",
  "annual_expiring",
  "price_not_applied",
  "card_expiring",
  "payment_due_soon",
] as const;

function titleFor(student: StudentRecord, primary: Signal): string {
  switch (primary.code) {
    case "payment_overdue":
      return `${student.name} está com parcelas em aberto`;
    case "card_failed":
      return `Cartão de ${student.name} foi recusado`;
    case "chargeback":
      return `${student.name} tem contestação aberta`;
    case "annual_expiring":
      return `Contrato anual de ${student.name} está vencendo`;
    case "price_not_applied":
      return `Reajuste de ${student.name} não foi aplicado`;
    case "card_expiring":
      return `Cartão de ${student.name} está vencendo`;
    case "renegotiation_broken":
      return `Acordo de ${student.name} está quebrado`;
    case "payment_due_soon":
      return `Mensalidade de ${student.name} vence em breve`;
    default:
      return `${student.name} tem um risco de recebível`;
  }
}

function actionsFor(primary: Signal, reference: string): ProblemAction[] {
  if (primary.code === "card_failed" || primary.code === "card_expiring") {
    return [
      {
        title: "Atualizar a forma de pagamento com o aluno",
        owner: "Financeiro",
        dueAt: addDays(reference, 2),
        kind: "payment",
      },
      {
        title: "Confirmar a próxima cobrança",
        owner: "Financeiro",
        dueAt: addDays(reference, 5),
        kind: "review",
      },
    ];
  }
  if (primary.code === "annual_expiring" || primary.code === "price_not_applied") {
    return [
      {
        title: "Renovar ou aplicar o reajuste previsto",
        owner: "Financeiro",
        dueAt: addDays(reference, 7),
        kind: "renegotiate",
      },
    ];
  }
  if (primary.code === "chargeback") {
    return [
      {
        title: "Responder a contestação com o comprovante",
        owner: "Financeiro",
        dueAt: addDays(reference, 1),
        kind: "payment",
      },
    ];
  }
  return [
    {
      title: "Contatar o aluno e combinar a regularização",
      owner: "Financeiro",
      dueAt: addDays(reference, 2),
      kind: "payment",
    },
    {
      title: "Registrar acordo com data e valor",
      owner: "Financeiro",
      dueAt: addDays(reference, 5),
      kind: "renegotiate",
    },
  ];
}

/**
 * Recebíveis — somente leitura. Não executa cobrança nem escrita financeira.
 * Um problema por aluno, com sinais de atraso, cartão, acordo e renovação.
 */
export const receivablesDetector: ProblemDetector = {
  id: "receivables",
  domain: "receivables",
  detect(ctx) {
    const reference = ctx.reference;
    const studentIds = new Set<string>([
      ...ctx.payments.openByStudent.keys(),
      ...ctx.payments.dueSoonByStudent.keys(),
      ...ctx.payments.attemptsByStudent.keys(),
      ...ctx.studentContracts.keys(),
      ...ctx.renegotiations.keys(),
    ]);
    const candidates: ProblemCandidate[] = [];

    for (const studentId of studentIds) {
      const student = ctx.students.get(studentId);
      if (!student) continue;

      const signals: Signal[] = [];
      const overdue = ctx.payments.openByStudent.get(studentId);
      const dueSoon = ctx.payments.dueSoonByStudent.get(studentId);
      const attempts = ctx.payments.attemptsByStudent.get(studentId) ?? [];
      const contracts = ctx.studentContracts.get(studentId) ?? [];
      const deals = ctx.renegotiations.get(studentId) ?? [];
      const monthly =
        contracts[0]?.monthlyValueCents ?? student.planValueCents;

      if (overdue && !ctx.claimedStudentIds.has(studentId)) {
        const overdueDays = Math.max(0, diffDays(overdue.oldestDueDate, reference));
        if (overdue.count >= 2 || overdueDays > 15) {
          signals.push({
            code: "payment_overdue",
            label: "Parcelas em aberto",
            detail: `${overdue.count} ${overdue.count === 1 ? "parcela" : "parcelas"} · ${formatBRL(
              overdue.totalCents,
            )} · desde ${formatDateBR(overdue.oldestDueDate)}`,
            days: 7,
            confidence: "high",
            source: "payments",
            impactCents: overdue.totalCents,
            impactLabel: "Parcelas vencidas",
            impactMethod: `${overdue.count} parcelas em aberto desde ${formatDateBR(
              overdue.oldestDueDate,
            )}`,
            cash: true,
          });
        }
      }

      if (dueSoon) {
        const delta = diffDays(reference, dueSoon.oldestDueDate);
        if (delta >= 0 && delta <= 3) {
          signals.push({
            code: "payment_due_soon",
            label: "Mensalidade a vencer",
            detail: `${formatBRL(dueSoon.totalCents)} vence em ${delta} dias (${formatDateBR(
              dueSoon.oldestDueDate,
            )})`,
            days: 7,
            confidence: "medium",
            source: "payments",
            impactCents: dueSoon.totalCents,
            impactLabel: "Mensalidade a vencer",
            impactMethod: `1 parcela que vence em ${formatDateBR(dueSoon.oldestDueDate)}`,
            cash: true,
          });
        }
      }

      const failedAttempt = attempts.find(
        (attempt) =>
          attempt.result === "failed" &&
          diffDays(attempt.attemptedAt.slice(0, 10), reference) <= 30,
      );
      const failedContract = contracts.find((contract) => contract.cardStatus === "failed");
      if (failedAttempt || failedContract) {
        signals.push({
          code: "card_failed",
          label: "Cartão recusado",
          detail: failedAttempt
            ? `Tentativa em ${formatDateBR(failedAttempt.attemptedAt)} · ${
                failedAttempt.reason ?? "sem motivo informado"
              }`
            : "Contrato do aluno está marcado com cartão recusado",
          days: 7,
          confidence: "high",
          source: "payment_attempts",
          impactCents: monthly,
          impactLabel: "Próxima fatura",
          impactMethod: `1 mensalidade de ${formatBRL(monthly)}`,
          cash: false,
        });
      }

      const chargeback = attempts.find(
        (attempt) =>
          attempt.result === "chargeback" &&
          diffDays(attempt.attemptedAt.slice(0, 10), reference) <= 30,
      );
      if (chargeback) {
        signals.push({
          code: "chargeback",
          label: "Contestação de pagamento",
          detail: `${formatBRL(chargeback.amountCents)} contestado em ${formatDateBR(
            chargeback.attemptedAt,
          )}`,
          days: 7,
          confidence: "high",
          source: "payment_attempts",
          impactCents: chargeback.amountCents,
          impactLabel: "Valor contestado",
          impactMethod: `cobrança contestada de ${formatBRL(chargeback.amountCents)}`,
          cash: true,
        });
      }

      for (const contract of contracts) {
        if (
          contract.cardExpiry &&
          contract.cardExpiry >= reference &&
          contract.cardExpiry <= addDays(reference, 30)
        ) {
          const delta = diffDays(reference, contract.cardExpiry);
          signals.push({
            code: "card_expiring",
            label: "Cartão vencendo",
            detail: `Validade ${formatDateBR(contract.cardExpiry)} (${delta} dias)`,
            days: 30,
            confidence: "medium",
            source: "student_contracts",
            impactCents: contract.monthlyValueCents,
            impactLabel: "Próxima fatura",
            impactMethod: `1 mensalidade de ${formatBRL(contract.monthlyValueCents)}`,
            cash: false,
          });
        }

        if (
          contract.endsAt &&
          contract.endsAt >= reference &&
          contract.endsAt <= addDays(reference, 30)
        ) {
          const delta = diffDays(reference, contract.endsAt);
          signals.push({
            code: "annual_expiring",
            label: "Contrato anual vencendo",
            detail: `Termina em ${formatDateBR(contract.endsAt)} (${delta} dias)`,
            days: 30,
            confidence: "high",
            source: "student_contracts",
            impactCents: contract.monthlyValueCents * 12,
            impactLabel: "Receita anual",
            impactMethod: `12 × ${formatBRL(contract.monthlyValueCents)}/mês`,
            cash: false,
          });
        }

        if (
          contract.nextAdjustmentAt &&
          contract.nextAdjustmentAt < reference &&
          contract.monthlyValueCents === student.planValueCents
        ) {
          const estimate = Math.round(contract.monthlyValueCents * 0.05 * 12);
          signals.push({
            code: "price_not_applied",
            label: "Reajuste não aplicado",
            detail: `Reajuste previsto para ${formatDateBR(contract.nextAdjustmentAt)} segue sem aplicação`,
            days: 30,
            confidence: "medium",
            source: "student_contracts",
            impactCents: estimate,
            impactLabel: "Reajuste estimado",
            impactMethod: `5% de ${formatBRL(contract.monthlyValueCents)} × 12 meses (estimativa)`,
            cash: false,
          });
        }
      }

      for (const deal of deals) {
        const broken =
          deal.status === "broken" ||
          (deal.status === "active" && deal.firstDueDate < addDays(reference, -5));
        if (!broken) continue;
        signals.push({
          code: "renegotiation_broken",
          label: "Acordo quebrado",
          detail: `Acordo de ${formatBRL(deal.agreedAmountCents)} em ${deal.installments}x desde ${formatDateBR(
            deal.firstDueDate,
          )}`,
          days: 7,
          confidence: "high",
          source: "renegotiations",
          impactCents: deal.agreedAmountCents,
          impactLabel: "Acordo em risco",
          impactMethod: `valor acordado de ${formatBRL(deal.agreedAmountCents)}`,
          cash: false,
        });
      }

      if (signals.length === 0) continue;

      const primary =
        SIGNAL_ORDER.map((code) => signals.find((signal) => signal.code === code)).find(
          (signal): signal is Signal => signal !== undefined,
        ) ?? signals[0];
      if (!primary) continue;

      /* Cobranças e contratos são riscos distintos; dentro de cada grupo não
         somamos a mesma fatura duas vezes. */
      const breakdown = [];
      for (const signal of signals.filter((item) => item.cash)) {
        if (
          signal.code === "chargeback" &&
          signals.some((item) => item.code === "payment_overdue")
        ) {
          continue;
        }
        if (signal.impactCents <= 0) continue;
        breakdown.push(
          impactItem(signal.impactLabel, signal.impactCents, signal.impactMethod),
        );
      }
      const contractSignals = signals
        .filter((signal) => !signal.cash && signal.impactCents > 0)
        .sort((a, b) => b.impactCents - a.impactCents);
      const topContract = contractSignals[0];
      if (topContract) {
        breakdown.push(
          impactItem(
            topContract.impactLabel,
            topContract.impactCents,
            topContract.impactMethod,
          ),
        );
      }

      const evidence: ProblemEvidence[] = signals.map((signal) => ({
        code: signal.code,
        label: signal.label,
        detail: signal.detail,
        source: signal.source,
      }));

      candidates.push(
        makeCandidate({
          domain: "receivables",
          code: primary.code,
          type: "payment",
          subject: { kind: "student", id: student.id, label: student.name },
          title: titleFor(student, primary),
          summary:
            signals.length > 1
              ? `${signals.length} sinais financeiros: ${signals
                  .map((signal) => signal.label.toLowerCase())
                  .join(", ")}.`
              : primary.detail,
          windowDays: Math.min(...signals.map((signal) => signal.days)),
          confidence: signals.some((signal) => signal.confidence === "high")
            ? "high"
            : "medium",
          impactCents: breakdown.reduce((sum, item) => sum + item.cents, 0),
          impactBreakdown: breakdown,
          evidence,
          actions: actionsFor(primary, reference),
          signals: signals.map((signal) => signal.code),
          studentId: student.id,
          student: student.queueItem,
        }),
      );
    }

    return candidates;
  },
};
