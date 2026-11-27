import { Router } from "express";
import { asyncHandler, queryInt, requireOrgId } from "../lib/http.js";
import { getProblemCenter } from "../services/problems.js";

const router = Router();

router.get(
  "/problems",
  asyncHandler(async (req, res) => {
    const orgId = requireOrgId(req);
    const horizon = queryInt(req.query.horizon, 7, 1, 90);
    res.json(getProblemCenter(orgId, horizon));
  }),
);

export default router;
