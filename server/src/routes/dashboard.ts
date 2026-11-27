import { Router } from "express";
import { asyncHandler, requireOrgId } from "../lib/http.js";
import { getDashboard } from "../services/analytics.js";

const router = Router();

router.get(
  "/dashboard",
  asyncHandler(async (req, res) => {
    const orgId = requireOrgId(req);
    res.json(getDashboard(orgId));
  }),
);

export default router;
