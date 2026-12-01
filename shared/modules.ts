import type { ModuleId, ModuleSummary } from "./contracts.js";

export type PlanId = "Essencial" | "Rede" | "Demonstração";

export interface ModuleDefinition {
  id: ModuleId;
  name: string;
  description: string;
  /** Planos que incluem o módulo. */
  plans: PlanId[];
}

export const MODULES: Record<ModuleId, ModuleDefinition> = {
  retention: {
    id: "retention",
    name: "Retenção",
    description: "Quem vai cancelar, quando e por quê.",
    plans: ["Essencial", "Rede", "Demonstração"],
  },
  occupancy: {
    id: "occupancy",
    name: "Ocupação",
    description: "Turma vazia, no-show e vaga desperdiçada.",
    plans: ["Rede", "Demonstração"],
  },
  training: {
    id: "training",
    name: "Treino e reavaliação",
    description: "Plano vencido, reavaliação atrasada e aderência baixa.",
    plans: ["Rede", "Demonstração"],
  },
  team: {
    id: "team",
    name: "Equipe",
    description: "Quem está executando a rotina de retenção.",
    plans: ["Rede", "Demonstração"],
  },
  equipment: {
    id: "equipment",
    name: "Equipamentos",
    description: "Preventiva, falha, tempo parado e custo por ativo.",
    plans: ["Rede", "Demonstração"],
  },
  receivables: {
    id: "receivables",
    name: "Recebíveis",
    description: "Atraso, cartão recusado, acordo e reajuste.",
    plans: ["Rede", "Demonstração"],
  },
  contracts: {
    id: "contracts",
    name: "Contratos",
    description: "Renovação automática, aviso prévio e reajuste.",
    plans: ["Rede", "Demonstração"],
  },
  reputation: {
    id: "reputation",
    name: "Reputação",
    description: "Detrator, avaliação negativa e reclamação recorrente.",
    plans: ["Rede", "Demonstração"],
  },
};

const PLAN_ORDER: PlanId[] = ["Essencial", "Rede", "Demonstração"];

export function modulesForPlan(plan: string): ModuleId[] {
  const normalized = PLAN_ORDER.includes(plan as PlanId) ? (plan as PlanId) : "Essencial";
  return (Object.values(MODULES) as ModuleDefinition[])
    .filter((module) => module.plans.includes(normalized))
    .map((module) => module.id);
}

/**
 * Lê um override JSON (`organizations.modules_json`) e devolve os módulos
 * efetivos. Se o JSON for inválido ou vazio, usa o plano.
 */
export function resolveModules(plan: string, modulesJson?: string | null): ModuleId[] {
  const fromPlan = modulesForPlan(plan);
  if (!modulesJson) return fromPlan;

  try {
    const parsed = JSON.parse(modulesJson) as unknown;
    if (!Array.isArray(parsed)) return fromPlan;
    const valid = parsed.filter((value): value is ModuleId =>
      typeof value === "string" && value in MODULES,
    );
    return valid.length > 0 ? valid : fromPlan;
  } catch {
    return fromPlan;
  }
}

export function moduleSummaries(plan: string, modulesJson?: string | null): ModuleSummary[] {
  const enabled = new Set(resolveModules(plan, modulesJson));
  return (Object.values(MODULES) as ModuleDefinition[]).map((module) => ({
    id: module.id,
    name: module.name,
    description: module.description,
    enabled: enabled.has(module.id),
    planLabel: module.plans[0] ?? "Essencial",
    lockedReason: enabled.has(module.id)
      ? null
      : `Disponível no plano ${module.plans[0] ?? "Rede"}.`,
  }));
}
