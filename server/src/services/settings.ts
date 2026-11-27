import type { SettingsResponse, UnitSummary } from "../../../shared/contracts.js";
import { getDb } from "../db/client.js";
import { getOrgSummary } from "./analytics.js";
import { loadSettings } from "./scoring.js";

/** Monta o payload de `/settings` uma vez, reutilizado pela rota e pelo demo estático. */
export function buildSettingsResponse(orgId: string): SettingsResponse {
  const db = getDb();
  const org = getOrgSummary(orgId);
  const settings = loadSettings(orgId);

  const units = db
    .prepare(
      `SELECT u.id, u.name, u.address,
              (SELECT COUNT(*) FROM students s WHERE s.unit_id = u.id AND s.status = 'active') AS students
         FROM units u WHERE u.org_id = ? ORDER BY u.name ASC`,
    )
    .all(orgId) as unknown as (UnitSummary & { students: number })[];

  const imports = db
    .prepare(
      `SELECT id, file_name, rows, inserted, updated, skipped, created_at
         FROM imports WHERE org_id = ? ORDER BY created_at DESC LIMIT 20`,
    )
    .all(orgId) as unknown as {
    id: string;
    file_name: string;
    rows: number;
    inserted: number;
    updated: number;
    skipped: number;
    created_at: string;
  }[];

  const weightsTotal =
    Math.round(
      (settings.weights.recency +
        settings.weights.frequencyDrop +
        settings.weights.payment +
        settings.weights.tenure +
        settings.weights.scheduleChange +
        settings.weights.assessment) *
        10,
    ) / 10;

  const scoreSync = db
    .prepare("SELECT MAX(created_at) AS date FROM risk_scores WHERE org_id = ?")
    .get(orgId) as unknown as { date: string | null };
  const importSync = db
    .prepare("SELECT MAX(created_at) AS date FROM imports WHERE org_id = ?")
    .get(orgId) as unknown as { date: string | null };
  const lastSyncAt =
    [scoreSync?.date, importSync?.date]
      .filter((value): value is string => Boolean(value))
      .sort()
      .at(-1) ?? null;

  return {
    org,
    units: units.map((unit) => ({
      id: unit.id,
      name: unit.name,
      address: unit.address,
      students: Number(unit.students),
    })),
    weights: settings.weights,
    comboMultiplier: settings.comboMultiplier,
    thresholds: { high: settings.high, mid: settings.mid },
    weightsTotal,
    importHistory: imports.map((row) => ({
      id: row.id,
      fileName: row.file_name,
      rows: Number(row.rows),
      inserted: Number(row.inserted),
      updated: Number(row.updated),
      skipped: Number(row.skipped),
      createdAt: row.created_at,
    })),
    lastSyncAt,
  };
}
