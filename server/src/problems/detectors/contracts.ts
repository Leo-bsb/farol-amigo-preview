import type { ProblemAction, ProblemEvidence } from "../../../../shared/contracts.js";
import { addDays, diffDays, formatBRL, formatDateBR, slugify } from "../../lib/format.js";
import type {
  DetectorContext,
  ProblemCandidate,
  ProblemDetector,
  SupplierContractRecord,
} from "../types.js";
import { impactItem, makeCandidate } from "../types.js";

interface Signal {
  code: string;
  label: string;
  detail: string;
  days: number;
  confidence: "high" | "medium" | "low";
  source: string;
}

const SIGNAL_ORDER = [
  "contract_expired",
  "notice_window",
  "auto_renewal_soon",
  "price_adjustment_soon",
] as const;

function signalsFor(contract: SupplierContractRecord, reference: string): Signal[] {
  const signals: Signal[] = [];
  if (!contract.endsAt) return signals;

  if (contract.endsAt < reference) {
    signals.push({
      code: "contract_expired",
      label: "Contrato vencido",
      detail: `Terminou em ${formatDateBR(contract.endsAt)} e segue ativo`,
      days: 7,
      confidence: "high",
      source: "supplier_contracts",
    });
    return signals;
  }

  const untilEnd = diffDays(reference, contract.endsAt);
  if (untilEnd <= contract.noticeDays) {
    signals.push({
      code: "notice_window",
      label: "Janela de aviso aberta",
      detail: `Aviso prévio de ${contract.noticeDays} dias · termina em ${formatDateBR(
        contract.endsAt,
      )}`,
      days: 7,
      confidence: "high",
      source: "supplier_contracts",
    });
  }

  if (contract.autoRenew && untilEnd <= 30) {
    signals.push({
      code: "auto_renewal_soon",
      label: "Renovação automática",
      detail: `Renova sozinho em ${untilEnd} dias (${formatDateBR(contract.endsAt)})`,
      days: 30,
      confidence: "high",
      source: "supplier_contracts",
    });
  }

  if (contract.nextAdjustmentAt && contract.nextAdjustmentAt <= addDays(reference, 30)) {
    const delta = diffDays(reference, contract.nextAdjustmentAt);
    signals.push({
      code: "price_adjustment_soon",
      label: "Reajuste próximo",
      detail:
        delta >= 0
          ? `Reajuste em ${delta} dias · índice ${contract.adjustmentIndex ?? "não informado"}`
          : `Reajuste vencido há ${Math.abs(delta)} dias · índice ${
              contract.adjustmentIndex ?? "não informado"
            }`,
      days: 30,
      confidence: "medium",
      source: "supplier_contracts",
    });
  }

  return signals;
}

function titleFor(contract: SupplierContractRecord, primary: Signal): string {
  switch (primary.code) {
    case "contract_expired":
      return `Contrato com ${contract.supplier} está vencido`;
    case "notice_window":
      return `Prazo de aviso do contrato com ${contract.supplier} está aberto`;
    case "auto_renewal_soon":
      return `Contrato com ${contract.supplier} renova automaticamente`;
    case "price_adjustment_soon":
      return `Contrato com ${contract.supplier} tem reajuste próximo`;
    default:
      return `Contrato com ${contract.supplier} pede atenção`;
  }
}

function actionsFor(contract: SupplierContractRecord, primary: Signal, reference: string): ProblemAction[] {
  if (primary.code === "contract_expired") {
    return [
      {
        title: "Regularizar o contrato vencido",
        owner: "Gestão",
        dueAt: addDays(reference, 2),
        kind: "renegotiate",
      },
      {
        title: "Anexar o documento atualizado",
        owner: "Administrativo",
        dueAt: addDays(reference, 7),
        kind: "review",
      },
    ];
  }
  if (primary.code === "price_adjustment_soon") {
    return [
      {
        title: "Negociar o reajuste antes da aplicação",
        owner: "Gestão",
        dueAt: addDays(reference, 10),
        kind: "renegotiate",
      },
    ];
  }
  return [
    {
      title: "Decidir entre renovar e cancelar dentro do prazo",
      owner: "Gestão",
      dueAt: addDays(reference, 3),
      kind: "renegotiate",
    },
    {
      title: "Pedir proposta alternativa ao fornecedor",
      owner: "Administrativo",
      dueAt: addDays(reference, 7),
      kind: "review",
    },
  ];
}

/**
 * Contratos de fornecedor: renovação automática, aviso prévio, reajuste,
 * contrato vencido e duplicidade por categoria.
 */
export const contractsDetector: ProblemDetector = {
  id: "contracts",
  domain: "contracts",
  detect(ctx) {
    const candidates: ProblemCandidate[] = [];
    const reference = ctx.reference;

    for (const contract of ctx.supplierContracts) {
      const signals = signalsFor(contract, reference);
      if (signals.length === 0) continue;

      const primary =
        SIGNAL_ORDER.map((code) => signals.find((signal) => signal.code === code)).find(
          (signal): signal is Signal => signal !== undefined,
        ) ?? signals[0];
      if (!primary) continue;

      const annual = contract.monthlyValueCents * 12;
      const breakdown = [];
      const hasRenewalSignal = signals.some(
        (signal) =>
          signal.code === "contract_expired" ||
          signal.code === "notice_window" ||
          signal.code === "auto_renewal_soon",
      );
      /*
       * O impacto é normalizado por mês para ficar comparável a retenção e
       * ocupação. O valor anual continua visível na evidência.
       */
      if (hasRenewalSignal && contract.monthlyValueCents > 0) {
        breakdown.push(
          impactItem(
            "Custo mensal do contrato",
            contract.monthlyValueCents,
            `1 mensalidade de ${formatBRL(contract.monthlyValueCents)} (${formatBRL(annual)}/ano)`,
          ),
        );
      }
      if (signals.some((signal) => signal.code === "price_adjustment_soon")) {
        const estimate = Math.round(contract.monthlyValueCents * 0.05);
        if (estimate > 0) {
          breakdown.push(
            impactItem(
              "Reajuste mensal estimado",
              estimate,
              `5% de ${formatBRL(contract.monthlyValueCents)} por mês (estimativa)`,
            ),
          );
        }
      }

      const evidence: ProblemEvidence[] = signals.map((signal) => ({
        code: signal.code,
        label: signal.label,
        detail: signal.detail,
        source: signal.source,
      }));
      if (contract.monthlyValueCents > 0) {
        evidence.push({
          code: "contract_value",
          label: "Valor do contrato",
          detail: `${formatBRL(contract.monthlyValueCents)}/mês · ${formatBRL(annual)}/ano`,
          source: "supplier_contracts",
        });
      }

      candidates.push(
        makeCandidate({
          domain: "contracts",
          code: primary.code,
          type: "contracts",
          subject: {
            kind: "contract",
            id: contract.id,
            label: contract.supplier,
          },
          title: titleFor(contract, primary),
          summary:
            signals.length > 1
              ? `${contract.category}: ${signals
                  .map((signal) => signal.label.toLowerCase())
                  .join(", ")}.`
              : primary.detail,
          windowDays: Math.min(...signals.map((signal) => signal.days)),
          confidence: signals.some((signal) => signal.confidence === "high")
            ? "high"
            : primary.confidence,
          impactCents: breakdown.reduce((sum, item) => sum + item.cents, 0),
          impactBreakdown: breakdown,
          evidence,
          actions: actionsFor(contract, primary, reference),
          signals: signals.map((signal) => signal.code),
        }),
      );
    }

    /* Duplicidade de fornecedor/categoria: um alerta por categoria. */
    const byCategory = new Map<string, SupplierContractRecord[]>();
    for (const contract of ctx.supplierContracts) {
      if (contract.status === "cancelled") continue;
      const list = byCategory.get(contract.category) ?? [];
      list.push(contract);
      byCategory.set(contract.category, list);
    }
    for (const [category, list] of byCategory) {
      if (list.length < 2) continue;
      const monthly = list.reduce(
        (sum, contract) => sum + contract.monthlyValueCents,
        0,
      );
      const cheapest = Math.min(...list.map((contract) => contract.monthlyValueCents));
      const savings = Math.round(cheapest * 12 * 0.1);
      const names = list.map((contract) => contract.supplier).join(", ");
      candidates.push(
        makeCandidate({
          domain: "contracts",
          code: "duplicate_supplier",
          type: "contracts",
          subject: {
            kind: "contract",
            id: `cat_${slugify(category)}`,
            label: category,
          },
          title: `${category} tem ${list.length} contratos ativos`,
          summary: `${names}. Consolidar pode evitar custo fixo mensal de ${formatBRL(monthly)}.`,
          windowDays: 90,
          confidence: "low",
          impactCents: savings,
          impactBreakdown:
            savings > 0
              ? [
                  impactItem(
                    "Economia estimada",
                    savings,
                    "10% do menor contrato anual da categoria",
                  ),
                ]
              : [],
          evidence: [
            {
              code: "duplicate_supplier",
              label: "Categoria duplicada",
              detail: `${list.length} contratos em ${category}: ${names}`,
              source: "supplier_contracts",
            },
          ],
          actions: [
            {
              title: "Consolidar fornecedores da mesma categoria",
              owner: "Gestão",
              dueAt: addDays(reference, 21),
              kind: "renegotiate",
            },
          ],
          signals: ["duplicate_supplier"],
        }),
      );
    }

    return candidates;
  },
};
