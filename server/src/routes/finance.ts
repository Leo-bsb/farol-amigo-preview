import { Router } from "express";
import { z } from "zod";
import type {
  CreateRenegotiationRequest,
  UpsertSupplierContractRequest,
} from "../../../shared/contracts.js";
import { isValidISODate } from "../lib/format.js";
import {
  asyncHandler,
  badRequest,
  parseBody,
  queryString,
  requireOrgId,
} from "../lib/http.js";
import { requireAnyModule } from "../services/modules.js";
import {
  createContract,
  createRenegotiation,
  deleteContract,
  getFinanceOverview,
  listContracts,
  updateContract,
  type FinanceStatusFilter,
} from "../services/finance.js";

const router = Router();

router.use("/finance", (req, _res, next) => {
  try {
    requireAnyModule(requireOrgId(req), ["receivables", "contracts"]);
    next();
  } catch (error) {
    next(error);
  }
});

const STATUS_FILTERS: FinanceStatusFilter[] = [
  "all",
  "overdue",
  "due_soon",
  "card_failed",
];

const isoDate = z
  .string()
  .trim()
  .refine(isValidISODate, "Data inválida (use AAAA-MM-DD)");

const contractSchema = z.object({
  supplier: z.string().trim().min(1).max(120),
  category: z.string().trim().min(1).max(80),
  unitId: z.string().trim().min(1).nullable().optional(),
  monthlyValueCents: z.number().int().min(0),
  startsAt: isoDate.nullable().optional(),
  endsAt: isoDate.nullable().optional(),
  autoRenew: z.boolean().optional(),
  noticeDays: z.number().int().min(0).max(3650).optional(),
  nextAdjustmentAt: isoDate.nullable().optional(),
  adjustmentIndex: z.string().trim().max(40).nullable().optional(),
  documentUrl: z.string().trim().max(500).nullable().optional(),
  status: z.enum(["active", "expiring", "cancelled", "expired"]).optional(),
});

const renegotiationSchema = z.object({
  studentId: z.string().trim().min(1),
  originalAmountCents: z.number().int().min(0),
  agreedAmountCents: z.number().int().min(0),
  installments: z.number().int().min(1).max(120),
  firstDueDate: isoDate,
});

router.get(
  "/finance/overview",
  asyncHandler(async (req, res) => {
    const orgId = requireOrgId(req);
    const status = (queryString(req.query.status) ?? "all") as FinanceStatusFilter;
    if (!STATUS_FILTERS.includes(status)) {
      throw badRequest(`Status inválido: ${status}`, { statuses: STATUS_FILTERS });
    }
    res.json(getFinanceOverview(orgId, { status }));
  }),
);

router.get(
  "/finance/contracts",
  asyncHandler(async (req, res) => {
    const orgId = requireOrgId(req);
    res.json(listContracts(orgId));
  }),
);

router.post(
  "/finance/contracts",
  asyncHandler(async (req, res) => {
    const orgId = requireOrgId(req);
    const body = parseBody<UpsertSupplierContractRequest>(contractSchema, req.body);
    res.status(201).json(createContract(orgId, body));
  }),
);

router.put(
  "/finance/contracts/:id",
  asyncHandler(async (req, res) => {
    const orgId = requireOrgId(req);
    const body = parseBody<Partial<UpsertSupplierContractRequest>>(
      contractSchema.partial(),
      req.body,
    );
    res.json(updateContract(orgId, req.params.id, body));
  }),
);

router.delete(
  "/finance/contracts/:id",
  asyncHandler(async (req, res) => {
    const orgId = requireOrgId(req);
    res.json(deleteContract(orgId, req.params.id));
  }),
);

router.post(
  "/finance/renegotiations",
  asyncHandler(async (req, res) => {
    const orgId = requireOrgId(req);
    const body = parseBody<CreateRenegotiationRequest>(renegotiationSchema, req.body);
    res.status(201).json(createRenegotiation(orgId, body));
  }),
);

export default router;
