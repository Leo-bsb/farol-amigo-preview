import { Router } from "express";
import type { RiskBand } from "../../../shared/contracts.js";
import { asyncHandler, queryInt, queryString, requireOrgId } from "../lib/http.js";
import { getOutreachPlan } from "../services/outreach-plan.js";

const router = Router();
const BANDS: RiskBand[] = ["high", "mid", "low"];

function readBand(value: unknown): RiskBand | undefined {
  const band = queryString(value);
  return band && (BANDS as string[]).includes(band) ? (band as RiskBand) : undefined;
}

router.get(
  "/outreach/plan",
  asyncHandler(async (req, res) => {
    const orgId = requireOrgId(req);
    res.json(
      getOutreachPlan(orgId, {
        band: readBand(req.query.band),
        limit: queryInt(req.query.limit, 24, 1, 100),
      }),
    );
  }),
);

export default router;
