import { Router } from "express";
import { z } from "zod";
import type { UpdateWeightsRequest } from "../../../shared/contracts.js";
import { getDb } from "../db/client.js";
import {
  asyncHandler,
  parseBody,
  requireOrgId,
  unprocessable,
} from "../lib/http.js";
import { nowISO } from "../lib/format.js";
import { loadSettings, recomputeAll } from "../services/scoring.js";
import { buildSettingsResponse } from "../services/settings.js";

const router = Router();

router.get(
  "/settings",
  asyncHandler(async (req, res) => {
    const orgId = requireOrgId(req);
    res.json(buildSettingsResponse(orgId));
  }),
);

const weightsSchema = z.object({
  recency: z.number(),
  frequencyDrop: z.number(),
  payment: z.number(),
  tenure: z.number(),
  scheduleChange: z.number(),
  assessment: z.number(),
});

const updateSchema = z.object({
  weights: weightsSchema,
  comboMultiplier: z.number().optional(),
  thresholds: z.object({ high: z.number(), mid: z.number() }).optional(),
});

router.put(
  "/settings/weights",
  asyncHandler(async (req, res) => {
    const orgId = requireOrgId(req);
    const body = parseBody(updateSchema, req.body) as UpdateWeightsRequest;

    const weights = body.weights;
    const total =
      weights.recency +
      weights.frequencyDrop +
      weights.payment +
      weights.tenure +
      weights.scheduleChange +
      weights.assessment;

    if (Object.values(weights).some((value) => value < 0)) {
      throw unprocessable("Os pesos não podem ser negativos");
    }
    if (Math.abs(total - 100) > 0.001) {
      throw unprocessable("A soma dos pesos deve ser exatamente 100", {
        weightsTotal: Math.round(total * 10) / 10,
      });
    }

    const current = loadSettings(orgId);
    const comboMultiplier = body.comboMultiplier ?? current.comboMultiplier;
    if (comboMultiplier < 1 || comboMultiplier > 1.5) {
      throw unprocessable("O multiplicador de combo deve estar entre 1 e 1.5");
    }

    const high = body.thresholds?.high ?? current.high;
    const mid = body.thresholds?.mid ?? current.mid;
    if (high < 0 || high > 100 || mid < 0 || mid > 100) {
      throw unprocessable("Os limites devem estar entre 0 e 100");
    }
    if (high <= mid) {
      throw unprocessable("O limite de risco alto deve ser maior que o limite de risco médio");
    }

    getDb()
      .prepare(
        `INSERT INTO settings (org_id, weights_json, combo_multiplier, high_threshold, mid_threshold, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(org_id) DO UPDATE SET
           weights_json = excluded.weights_json,
           combo_multiplier = excluded.combo_multiplier,
           high_threshold = excluded.high_threshold,
           mid_threshold = excluded.mid_threshold,
           updated_at = excluded.updated_at`,
      )
      .run(orgId, JSON.stringify(weights), comboMultiplier, high, mid, nowISO());

    recomputeAll(orgId);
    res.json(buildSettingsResponse(orgId));
  }),
);

export default router;
