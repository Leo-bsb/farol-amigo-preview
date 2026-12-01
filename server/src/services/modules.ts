import type { ModuleId, ModuleSummary } from "../../../shared/contracts.js";
import { moduleSummaries, resolveModules } from "../../../shared/modules.js";
import { getDb } from "../db/client.js";
import { ApiError } from "../lib/http.js";

export interface OrgModuleState {
  plan: string;
  modulesJson: string | null;
  modules: ModuleId[];
  summaries: ModuleSummary[];
}

export function loadOrgModules(orgId: string): OrgModuleState {
  const row = getDb()
    .prepare("SELECT plan, modules_json FROM organizations WHERE id = ?")
    .get(orgId) as unknown as { plan: string; modules_json: string | null } | undefined;
  const plan = row?.plan ?? "Essencial";
  const modulesJson = row?.modules_json ?? null;
  return {
    plan,
    modulesJson,
    modules: resolveModules(plan, modulesJson),
    summaries: moduleSummaries(plan, modulesJson),
  };
}

export function listModules(orgId: string): ModuleSummary[] {
  return loadOrgModules(orgId).summaries;
}

export function requireModule(orgId: string, moduleId: ModuleId): void {
  const { modules } = loadOrgModules(orgId);
  if (!modules.includes(moduleId)) {
    throw new ApiError(
      403,
      "module_locked",
      `O módulo ${moduleId} não está habilitado no plano desta organização.`,
      { module: moduleId },
    );
  }
}

export function requireAnyModule(orgId: string, moduleIds: ModuleId[]): void {
  const { modules } = loadOrgModules(orgId);
  if (!moduleIds.some((moduleId) => modules.includes(moduleId))) {
    throw new ApiError(
      403,
      "module_locked",
      "Nenhum dos módulos necessários está habilitado no plano desta organização.",
      { modules: moduleIds },
    );
  }
}
