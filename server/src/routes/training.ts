import { Router } from "express";
import { z } from "zod";
import type {
  CreateAssessmentRequest,
  UpsertTrainingPlanRequest,
} from "../../../shared/contracts.js";
import {
  asyncHandler,
  badRequest,
  parseBody,
  queryString,
  requireOrgId,
} from "../lib/http.js";
import { isValidISODate } from "../lib/format.js";
import { requireModule } from "../services/modules.js";
import {
  createAssessment,
  getTrainingOverview,
  upsertTrainingPlan,
  type TrainingStatusFilter,
} from "../services/training.js";

const router = Router();

router.use("/training", (req, _res, next) => {
  try {
    requireModule(requireOrgId(req), "training");
    next();
  } catch (error) {
    next(error);
  }
});

const STATUS_FILTERS: TrainingStatusFilter[] = [
  "all",
  "missing",
  "stale",
  "assessment_overdue",
  "assessment_due",
  "adherence_low",
];

const isoDate = z
  .string()
  .trim()
  .refine(isValidISODate, "Data inválida (use AAAA-MM-DD)");

const planSchema = z.object({
  instructor: z.string().trim().min(1).max(120).optional(),
  status: z.enum(["active", "stale"]).optional(),
  prescribedSessionsPerWeek: z.number().int().min(0).max(21).nullable().optional(),
  startedAt: isoDate.nullable().optional(),
  nextReviewAt: isoDate.nullable().optional(),
});

const assessmentSchema = z.object({
  studentId: z.string().trim().min(1),
  date: isoDate.optional(),
  type: z.string().trim().min(1).max(40).optional(),
  professional: z.string().trim().max(120).nullable().optional(),
  nextDueAt: isoDate.nullable().optional(),
});

router.get(
  "/training/overview",
  asyncHandler(async (req, res) => {
    const orgId = requireOrgId(req);
    const rawStatus = queryString(req.query.status) ?? "all";
    const status = (
      rawStatus === "low_adherence" ? "adherence_low" : rawStatus
    ) as TrainingStatusFilter;
    if (!STATUS_FILTERS.includes(status)) {
      throw badRequest(`Status inválido: ${rawStatus}`, { statuses: STATUS_FILTERS });
    }
    res.json(
      getTrainingOverview(orgId, {
        status,
        instructor: queryString(req.query.instructor),
      }),
    );
  }),
);

const upsertPlanHandler = asyncHandler(async (req, res) => {
  const orgId = requireOrgId(req);
  const body = parseBody<UpsertTrainingPlanRequest>(planSchema, req.body);
  res.json(upsertTrainingPlan(orgId, req.params.studentId, body));
});

router.put("/training/plans/:studentId", upsertPlanHandler);
/* Alias usado pelo cliente atual; o contrato canônico é /training/plans/:studentId. */
router.put("/training/:studentId/plan", upsertPlanHandler);

router.post(
  "/training/assessments",
  asyncHandler(async (req, res) => {
    const orgId = requireOrgId(req);
    const body = parseBody<CreateAssessmentRequest>(assessmentSchema, req.body);
    res.status(201).json(createAssessment(orgId, body));
  }),
);

export default router;
