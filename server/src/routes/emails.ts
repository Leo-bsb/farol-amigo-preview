import { Router } from "express";
import { z } from "zod";
import type {
  EmailLogEntry,
  EmailPreviewResponse,
  EmailSettingsResponse,
  SendEmailResponse,
  UpdateEmailSettingsRequest,
} from "../../../shared/contracts.js";
import { asyncHandler, parseBody, queryInt, requireOrgId } from "../lib/http.js";
import { getOrgSummary } from "../services/analytics.js";
import {
  buildWeeklyDigest,
  getEmailSettings,
  listEmailLog,
  sendWeeklyDigest,
  updateEmailSettings,
} from "../services/email.js";

const router = Router();

router.get(
  "/emails/settings",
  asyncHandler(async (req, res) => {
    const orgId = requireOrgId(req);
    const response: EmailSettingsResponse = {
      org: getOrgSummary(orgId),
      settings: getEmailSettings(orgId),
    };
    res.json(response);
  }),
);

// Forma validada aqui; as regras de negócio (1–10, faixas) devolvem 422 no serviço.
const updateSchema = z.object({
  enabled: z.boolean().optional(),
  recipients: z.array(z.string()).optional(),
  weekday: z.number().optional(),
  hour: z.number().optional(),
});

router.put(
  "/emails/settings",
  asyncHandler(async (req, res) => {
    const orgId = requireOrgId(req);
    const patch = parseBody(updateSchema, req.body) as UpdateEmailSettingsRequest;
    const response: EmailSettingsResponse = {
      org: getOrgSummary(orgId),
      settings: updateEmailSettings(orgId, patch),
    };
    res.json(response);
  }),
);

router.get(
  "/emails/preview",
  asyncHandler(async (req, res) => {
    const orgId = requireOrgId(req);
    const digest = buildWeeklyDigest(orgId);
    const response: EmailPreviewResponse = {
      subject: digest.subject,
      html: digest.html,
      text: digest.text,
      recipientCount: digest.recipients.length,
      itemCount: digest.itemCount,
      valueAtRiskCents: digest.valueAtRiskCents,
    };
    res.json(response);
  }),
);

const sendSchema = z.object({
  dryRun: z.boolean().optional(),
});

router.post(
  "/emails/send",
  asyncHandler(async (req, res) => {
    const orgId = requireOrgId(req);
    const body = parseBody(sendSchema, req.body ?? {});
    const response: SendEmailResponse = await sendWeeklyDigest(orgId, { dryRun: body.dryRun });
    res.json(response);
  }),
);

router.get(
  "/emails/log",
  asyncHandler(async (req, res) => {
    const orgId = requireOrgId(req);
    const limit = queryInt(req.query.limit, 20, 1, 100);
    const entries: EmailLogEntry[] = listEmailLog(orgId, limit);
    res.json(entries);
  }),
);

export default router;
