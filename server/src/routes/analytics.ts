import { Router } from "express";
import { asyncHandler, queryInt, requireOrgId } from "../lib/http.js";
import { getMapAnalytics, getRecoveryAnalytics } from "../services/analytics.js";

const router = Router();

router.get(
  "/analytics/map",
  asyncHandler(async (req, res) => {
    const orgId = requireOrgId(req);
    res.json(getMapAnalytics(orgId));
  }),
);

router.get(
  "/analytics/recovery",
  asyncHandler(async (req, res) => {
    const orgId = requireOrgId(req);
    const days = queryInt(req.query.days, 30, 1, 365);
    res.json(getRecoveryAnalytics(orgId, days));
  }),
);

export default router;
