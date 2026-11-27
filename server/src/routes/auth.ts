import { Router } from "express";
import { z } from "zod";
import type { OrgSummary, SessionResponse } from "../../../shared/contracts.js";
import { getDb } from "../db/client.js";
import { asyncHandler, notFound, parseBody } from "../lib/http.js";
import { getOrgRow, getOrgSummary } from "../services/analytics.js";

const router = Router();

router.get(
  "/auth/orgs",
  asyncHandler(async (_req, res) => {
    const rows = getDb()
      .prepare("SELECT id FROM organizations ORDER BY name ASC")
      .all() as unknown as { id: string }[];
    const orgs: OrgSummary[] = rows.map((row) => getOrgSummary(row.id));
    res.json(orgs);
  }),
);

const demoBody = z.object({ orgId: z.string().min(1) });

router.post(
  "/auth/demo",
  asyncHandler(async (req, res) => {
    const body = parseBody(demoBody, req.body);
    const org = getOrgRow(body.orgId);
    if (!org) throw notFound("Organização não encontrada");

    const response: SessionResponse = {
      token: `demo:${org.id}`,
      org: getOrgSummary(org.id),
      demo: true,
    };
    res.json(response);
  }),
);

export default router;
