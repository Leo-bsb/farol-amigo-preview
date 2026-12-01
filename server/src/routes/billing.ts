import { Router } from "express";
import { z } from "zod";
import type { CreateCheckoutRequest } from "../../../shared/contracts.js";
import {
  asyncHandler,
  parseBody,
  requireOrgId,
} from "../lib/http.js";
import {
  createCheckout,
  getBillingStatus,
  listBillingEvents,
} from "../services/asaas.js";

const router = Router();

const checkoutSchema = z.object({
  plan: z.enum(["Essencial", "Rede"]).optional(),
  document: z.string().trim().max(20).optional(),
  email: z.string().trim().email("E-mail inválido").optional(),
});

router.get(
  "/billing/status",
  asyncHandler(async (req, res) => {
    const orgId = requireOrgId(req);
    res.json(getBillingStatus(orgId));
  }),
);

router.post(
  "/billing/checkout",
  asyncHandler(async (req, res) => {
    const orgId = requireOrgId(req);
    const body = parseBody<CreateCheckoutRequest>(checkoutSchema, req.body);
    res.json(await createCheckout(orgId, body));
  }),
);

router.get(
  "/billing/events",
  asyncHandler(async (req, res) => {
    const orgId = requireOrgId(req);
    res.json(listBillingEvents(orgId));
  }),
);

export default router;
