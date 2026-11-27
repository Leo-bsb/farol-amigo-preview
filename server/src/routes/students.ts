import { Router } from "express";
import type { RiskBand } from "../../../shared/contracts.js";
import { asyncHandler, notFound, queryInt, queryString, requireOrgId } from "../lib/http.js";
import { getStudentDetail, listQueueItems } from "../services/students.js";

const router = Router();
const BANDS: RiskBand[] = ["high", "mid", "low"];

function readBand(value: unknown): RiskBand | undefined {
  const band = queryString(value);
  return band && (BANDS as string[]).includes(band) ? (band as RiskBand) : undefined;
}

router.get(
  "/risk/queue",
  asyncHandler(async (req, res) => {
    const orgId = requireOrgId(req);
    const result = listQueueItems(orgId, {
      band: readBand(req.query.band),
      search: queryString(req.query.search),
      limit: queryInt(req.query.limit, 50, 1, 500),
    });
    res.json(result);
  }),
);

router.get(
  "/students",
  asyncHandler(async (req, res) => {
    const orgId = requireOrgId(req);
    const page = queryInt(req.query.page, 1, 1, 10_000);
    const pageSize = queryInt(req.query.pageSize, 25, 1, 100);

    const result = listQueueItems(orgId, {
      band: readBand(req.query.band),
      unitId: queryString(req.query.unitId),
      search: queryString(req.query.search),
      limit: pageSize,
      offset: (page - 1) * pageSize,
    });

    res.json({
      items: result.items,
      total: result.total,
      page,
      pageSize,
    });
  }),
);

router.get(
  "/students/:id",
  asyncHandler(async (req, res) => {
    const orgId = requireOrgId(req);
    const detail = getStudentDetail(orgId, req.params.id ?? "");
    if (!detail) throw notFound("Aluno não encontrado");
    res.json(detail);
  }),
);

export default router;
