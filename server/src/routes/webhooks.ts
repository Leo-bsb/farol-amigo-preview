import { Router } from "express";
import { asyncHandler } from "../lib/http.js";
import { processAsaasWebhook } from "../services/asaas.js";

const router = Router();

/**
 * Webhook público do Asaas. Não usa `requireOrgId`: a organização é
 * identificada pelo `externalReference`/cliente do pagamento.
 */
router.post(
  "/webhooks/asaas",
  asyncHandler(async (req, res) => {
    const token = req.header("asaas-access-token") ?? undefined;
    res.json(processAsaasWebhook(req.body, token));
  }),
);

export default router;
