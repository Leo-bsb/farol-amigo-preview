import type {
  OutreachPlanResponse,
  RiskBand,
} from "../../../shared/contracts.js";
import { clamp, todayISO } from "../lib/format.js";
import { getOrgSummary } from "./analytics.js";
import { campaignFrom } from "./outreach.js";
import { latestSnapshotDate, listQueueItems } from "./students.js";

export interface OutreachPlanOptions {
  /** Quantos alunos vêm com plano completo na resposta. */
  limit?: number;
  band?: RiskBand;
}

/**
 * Lista a fila de alto/médio risco já com o plano de abordagem de cada aluno.
 *
 * A campanha é calculada sobre a fila inteira (até 500 itens) para que o
 * resumo não fique subestimado quando a interface pede só 24 fichas.
 */
export function getOutreachPlan(
  orgId: string,
  options: OutreachPlanOptions = {},
): OutreachPlanResponse {
  const limit = Math.round(clamp(options.limit ?? 24, 1, 100));
  const query = options.band
    ? { band: options.band, limit: 500 }
    : { bands: ["high", "mid"] as RiskBand[], limit: 500 };

  const all = listQueueItems(orgId, query).items;

  return {
    org: getOrgSummary(orgId),
    snapshotDate: latestSnapshotDate(orgId) ?? todayISO(),
    campaign: campaignFrom(all),
    items: all.slice(0, limit),
  };
}
