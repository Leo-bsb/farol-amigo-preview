import { getDb } from "../db/client.js";
import type { NicheId } from "../../../shared/contracts.js";
import {
  DEFAULT_NICHE,
  nicheFor,
  type NicheConfig,
} from "../../../shared/niches.js";

/** Resolve o pack de nicho da organização. Nunca confia em input do cliente. */
export function getNiche(orgId: string): NicheConfig {
  const row = getDb()
    .prepare("SELECT segment FROM organizations WHERE id = ?")
    .get(orgId) as unknown as { segment: NicheId } | undefined;
  return nicheFor(row?.segment ?? DEFAULT_NICHE);
}
