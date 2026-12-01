import type { ProblemAction, ProblemEvidence } from "../../../../shared/contracts.js";
import {
  addDays,
  diffDays,
  formatBRL,
  formatDateBR,
} from "../../lib/format.js";
import type {
  DetectorContext,
  EquipmentRecord,
  ProblemCandidate,
  ProblemDetector,
} from "../types.js";
import { impactItem, makeCandidate } from "../types.js";

interface Signal {
  code: string;
  label: string;
  detail: string;
  days: number;
  confidence: "high" | "medium";
  source: string;
  repaired: boolean;
  downtime: boolean;
}

const SIGNAL_ORDER = [
  "asset_down",
  "preventive_overdue",
  "recurring_failure",
  "incident_open",
  "repair_vs_replace",
  "critical_no_plan",
  "preventive_due_soon",
  "warranty_expiring",
] as const;

function activePlan(asset: EquipmentRecord) {
  return asset.plans
    .filter((plan) => plan.active)
    .sort((a, b) => {
      if (!a.nextDueAt && b.nextDueAt) return 1;
      if (a.nextDueAt && !b.nextDueAt) return -1;
      return (a.nextDueAt ?? "").localeCompare(b.nextDueAt ?? "");
    })[0];
}

function signalsFor(asset: EquipmentRecord, reference: string): Signal[] {
  const signals: Signal[] = [];
  const plan = activePlan(asset);
  const replacement = asset.replacementValueCents;

  if (asset.status === "down" && diffDays(asset.updatedAt, reference) > 2) {
    signals.push({
      code: "asset_down",
      label: "Ativo parado",
      detail: `Parado desde ${formatDateBR(asset.updatedAt)} (${diffDays(
        asset.updatedAt,
        reference,
      )} dias)`,
      days: 7,
      confidence: "high",
      source: "equipment",
      repaired: true,
      downtime: true,
    });
  }

  if (plan?.nextDueAt && plan.nextDueAt < reference) {
    signals.push({
      code: "preventive_overdue",
      label: "Preventiva vencida",
      detail: `Venceu em ${formatDateBR(plan.nextDueAt)} · ${plan.responsible ?? "sem responsável"}`,
      days: 7,
      confidence: "high",
      source: "maintenance_plans",
      repaired: true,
      downtime: false,
    });
  }

  const cost90d = asset.events
    .filter(
      (event) =>
        event.kind === "corrective" &&
        event.status === "done" &&
        (event.finishedAt ?? event.startedAt ?? "") >= addDays(reference, -90),
    )
    .reduce((sum, event) => sum + event.costCents, 0);

  if (asset.correctiveCount90d >= 3) {
    signals.push({
      code: "recurring_failure",
      label: "Falhas recorrentes",
      detail: `${asset.correctiveCount90d} corretivas em 90 dias · ${formatBRL(cost90d)}`,
      days: 30,
      confidence: "high",
      source: "maintenance_events",
      repaired: false,
      downtime: false,
    });
  }

  if (asset.openIncidentDays >= 1) {
    signals.push({
      code: "incident_open",
      label: "Incidente aberto",
      detail: `Incidente aberto há ${asset.openIncidentDays} dias`,
      days: 7,
      confidence: "high",
      source: "equipment_incidents",
      repaired: true,
      downtime: true,
    });
  }

  if (replacement > 0 && asset.correctiveCost12mCents > replacement * 0.4) {
    signals.push({
      code: "repair_vs_replace",
      label: "Reparo perto do valor de troca",
      detail: `${formatBRL(asset.correctiveCost12mCents)} em reparos nos últimos 12 meses · ${Math.round(
        (asset.correctiveCost12mCents / replacement) * 100,
      )}% de ${formatBRL(replacement)} (valor de reposição)`,
      days: 90,
      confidence: "medium",
      source: "maintenance_events",
      repaired: false,
      downtime: false,
    });
  }

  if (asset.criticality === "high" && !plan) {
    signals.push({
      code: "critical_no_plan",
      label: "Ativo crítico sem plano",
      detail: "Equipamento de criticidade alta sem plano de preventiva ativo",
      days: 30,
      confidence: "high",
      source: "maintenance_plans",
      repaired: false,
      downtime: false,
    });
  }

  if (plan?.nextDueAt && plan.nextDueAt >= reference && plan.nextDueAt <= addDays(reference, 7)) {
    signals.push({
      code: "preventive_due_soon",
      label: "Preventiva chegando",
      detail: `Agendada para ${formatDateBR(plan.nextDueAt)}`,
      days: 7,
      confidence: "medium",
      source: "maintenance_plans",
      repaired: false,
      downtime: false,
    });
  }

  if (
    asset.warrantyUntil &&
    asset.warrantyUntil >= reference &&
    asset.warrantyUntil <= addDays(reference, 30)
  ) {
    signals.push({
      code: "warranty_expiring",
      label: "Garantia vencendo",
      detail: `Garantia até ${formatDateBR(asset.warrantyUntil)}`,
      days: 30,
      confidence: "medium",
      source: "equipment",
      repaired: false,
      downtime: false,
    });
  }

  return signals;
}

function titleFor(asset: EquipmentRecord, primary: Signal, reference: string): string {
  switch (primary.code) {
    case "asset_down":
      return `${asset.name} está parado há ${diffDays(asset.updatedAt, reference)} dias`;
    case "preventive_overdue":
      return `Preventiva de ${asset.name} está vencida`;
    case "recurring_failure":
      return `${asset.name} teve ${asset.correctiveCount90d} corretivas em 90 dias`;
    case "incident_open":
      return `${asset.name} tem incidente aberto`;
    case "repair_vs_replace":
      return `Reparo de ${asset.name} se aproxima do valor de troca`;
    case "critical_no_plan":
      return `${asset.name} é crítico e está sem plano de manutenção`;
    case "preventive_due_soon":
      return `Preventiva de ${asset.name} está chegando`;
    case "warranty_expiring":
      return `Garantia de ${asset.name} está vencendo`;
    default:
      return `${asset.name} precisa de manutenção`;
  }
}

function actionsFor(asset: EquipmentRecord, primary: Signal, reference: string): ProblemAction[] {
  const owner = activePlan(asset)?.responsible ?? "Manutenção";
  const actions: ProblemAction[] = [];
  if (primary.code === "asset_down" || primary.code === "incident_open") {
    actions.push({
      title: "Abrir ordem de serviço e retirar o ativo de uso",
      owner,
      dueAt: addDays(reference, 1),
      kind: "maintenance",
    });
    actions.push({
      title: "Chamar o fornecedor e registrar o custo",
      owner,
      dueAt: addDays(reference, 2),
      kind: "maintenance",
    });
  } else if (primary.code === "preventive_overdue" || primary.code === "preventive_due_soon") {
    actions.push({
      title: "Agendar a preventiva com o responsável",
      owner,
      dueAt: addDays(reference, primary.code === "preventive_overdue" ? 2 : 7),
      kind: "maintenance",
    });
  } else if (primary.code === "repair_vs_replace") {
    actions.push({
      title: "Comparar reparo com a troca do ativo",
      owner: "Gestão",
      dueAt: addDays(reference, 14),
      kind: "review",
    });
  } else if (primary.code === "critical_no_plan") {
    actions.push({
      title: "Criar plano de preventiva para o ativo crítico",
      owner: "Manutenção",
      dueAt: addDays(reference, 7),
      kind: "inspect",
    });
  } else {
    actions.push({
      title: "Inspecionar o ativo e registrar a próxima data",
      owner,
      dueAt: addDays(reference, 7),
      kind: "inspect",
    });
  }
  return actions;
}

/**
 * Equipamentos: preventiva, falha recorrente, ativo parado, reparo versus
 * troca, garantia e incidente. Um problema por ativo.
 */
export const equipmentDetector: ProblemDetector = {
  id: "equipment",
  domain: "equipment",
  detect(ctx) {
    const candidates: ProblemCandidate[] = [];

    for (const asset of ctx.equipment) {
      const signals = signalsFor(asset, ctx.reference);
      if (signals.length === 0) continue;

      const primary =
        SIGNAL_ORDER.map((code) => signals.find((signal) => signal.code === code)).find(
          (signal): signal is Signal => signal !== undefined,
        ) ?? signals[0];
      if (!primary) continue;

      const breakdown = [];
      const repairEstimate =
        asset.lastCorrectiveCostCents > 0
          ? asset.lastCorrectiveCostCents
          : Math.round(asset.replacementValueCents * 0.15);
      const hasRepairSignal = signals.some((signal) => signal.repaired);
      const hasRecurring = signals.some((signal) => signal.code === "recurring_failure");
      const hasReplace = signals.some((signal) => signal.code === "repair_vs_replace");
      const hasCriticalNoPlan = signals.some((signal) => signal.code === "critical_no_plan");

      if (hasReplace && asset.replacementValueCents > 0) {
        breakdown.push(
          impactItem(
            "Risco de troca antecipada",
            Math.round(asset.replacementValueCents * 0.2),
            `20% de ${formatBRL(asset.replacementValueCents)} (valor de reposição)`,
          ),
        );
      } else if (hasRecurring) {
        const cost90d = asset.events
          .filter(
            (event) =>
              event.kind === "corrective" &&
              event.status === "done" &&
              (event.finishedAt ?? event.startedAt ?? "") >= addDays(ctx.reference, -90),
          )
          .reduce((sum, event) => sum + event.costCents, 0);
        if (cost90d > 0) {
          breakdown.push(
            impactItem(
              "Corretivas recentes",
              cost90d,
              `${asset.correctiveCount90d} corretivas nos últimos 90 dias`,
            ),
          );
        }
      } else if (hasRepairSignal && repairEstimate > 0) {
        breakdown.push(
          impactItem(
            "Reparo estimado",
            repairEstimate,
            asset.lastCorrectiveCostCents > 0
              ? "último custo corretivo registrado"
              : "15% do valor de reposição",
          ),
        );
      }

      const downtimeSignal = signals.find((signal) => signal.downtime);
      if (downtimeSignal) {
        const days = Math.max(
          asset.status === "down" ? Math.max(0, diffDays(asset.updatedAt, ctx.reference)) : 0,
          asset.openIncidentDays,
        );
        const unitRevenue = ctx.revenue.byUnit.get(asset.unitId);
        const perDay = unitRevenue?.perDayCents ?? 0;
        /*
         * Um ativo parado não derruba a receita inteira da unidade. A fatia é
         * proporcional à criticidade e fica explícita no método.
         */
        const share =
          asset.criticality === "high" ? 0.1 : asset.criticality === "medium" ? 0.05 : 0.02;
        if (days > 0 && perDay > 0) {
          const downtimeCents = Math.round(days * perDay * share);
          if (downtimeCents > 0) {
            breakdown.push(
              impactItem(
                "Receita parada",
                downtimeCents,
                `${days} dias × ${formatBRL(perDay)}/dia × ${Math.round(
                  share * 100,
                )}% (criticidade ${asset.criticality})`,
              ),
            );
          }
        }
      }

      if (hasCriticalNoPlan && !hasReplace && asset.replacementValueCents > 0) {
        breakdown.push(
          impactItem(
            "Provisão de risco",
            Math.round(asset.replacementValueCents * 0.1),
            "10% do valor de reposição como provisão",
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
          domain: "equipment",
          code: primary.code,
          type: "equipment",
          subject: {
            kind: "asset",
            id: asset.id,
            label: asset.name,
          },
          title: titleFor(asset, primary, ctx.reference),
          summary:
            signals.length > 1
              ? `${asset.name}: ${signals.map((signal) => signal.label.toLowerCase()).join(", ")}.`
              : primary.detail,
          windowDays: Math.min(...signals.map((signal) => signal.days)),
          confidence: signals.some((signal) => signal.confidence === "high")
            ? "high"
            : "medium",
          impactCents: breakdown.reduce((sum, item) => sum + item.cents, 0),
          impactBreakdown: breakdown,
          evidence,
          actions: actionsFor(asset, primary, ctx.reference),
          signals: signals.map((signal) => signal.code),
        }),
      );
    }

    return candidates;
  },
};
