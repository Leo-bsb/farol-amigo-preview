import { Router } from "express";
import { z } from "zod";
import type { ProblemDomain, UpdateProblemStateRequest } from "../../../shared/contracts.js";
import { MODULES } from "../../../shared/modules.js";
import {
  asyncHandler,
  badRequest,
  notFound,
  parseBody,
  queryInt,
  queryString,
  requireOrgId,
} from "../lib/http.js";
import { listModules } from "../services/modules.js";
import { getProblemCenter, updateProblemState } from "../services/problems.js";

const router = Router();
const DOMAINS = Object.keys(MODULES) as ProblemDomain[];

const updateStateSchema = z.object({
  status: z.enum(["open", "in_progress", "resolved", "dismissed"]),
  owner: z.string().trim().min(1).max(120).optional(),
  note: z.string().trim().max(500).optional(),
});

router.get(
  "/problems",
  asyncHandler(async (req, res) => {
    const orgId = requireOrgId(req);
    const horizon = queryInt(req.query.horizon, 7, 1, 90);
    const domain = queryString(req.query.domain);
    if (domain && !DOMAINS.includes(domain as ProblemDomain)) {
      throw badRequest(`Domínio inválido: ${domain}`, { domains: DOMAINS });
    }
    res.json(
      getProblemCenter(orgId, horizon, {
        domain: domain as ProblemDomain | undefined,
      }),
    );
  }),
);

router.get(
  "/modules",
  asyncHandler(async (req, res) => {
    const orgId = requireOrgId(req);
    res.json(listModules(orgId));
  }),
);

router.post(
  "/problems/:id/state",
  asyncHandler(async (req, res) => {
    const orgId = requireOrgId(req);
    const input = parseBody<UpdateProblemStateRequest>(updateStateSchema, req.body);
    const problem = updateProblemState(orgId, req.params.id, input);
    if (!problem) throw notFound("Problema não encontrado para o estado informado");
    res.json(problem);
  }),
);

export default router;
