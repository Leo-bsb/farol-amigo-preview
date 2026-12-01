import { randomUUID } from "node:crypto";
import type {
  BillingEvent,
  BillingStatus,
  BillingStatusResponse,
  CreateCheckoutRequest,
  CreateCheckoutResponse,
} from "../../../shared/contracts.js";
import { getDb } from "../db/client.js";
import { addDays, nowISO, todayISO } from "../lib/format.js";
import {
  ApiError,
  badRequest,
  notFound,
  unauthorized,
  unprocessable,
} from "../lib/http.js";
import { getOrgSummary } from "./analytics.js";

const DEFAULT_APP_URL = "http://localhost:3333";
const STATUSES: BillingStatus[] = [
  "trial",
  "active",
  "past_due",
  "cancelled",
  "mock",
];

const EVENT_STATUS: Record<string, BillingStatus> = {
  PAYMENT_RECEIVED: "active",
  PAYMENT_CONFIRMED: "active",
  PAYMENT_OVERDUE: "past_due",
  SUBSCRIPTION_DELETED: "cancelled",
  PAYMENT_DELETED: "cancelled",
  PAYMENT_REFUNDED: "past_due",
  PAYMENT_CHARGEBACK: "past_due",
};

interface AsaasConfig {
  apiKey: string | null;
  baseUrl: string;
  webhookToken: string | null;
  companyDocument: string | null;
  mock: boolean;
}

interface BillingOrgRow {
  id: string;
  plan: string;
  billing_status: string;
  asaas_customer_id: string | null;
  asaas_subscription_id: string | null;
  billing_checkout_url: string | null;
  trial_ends_at: string | null;
  billing_started_at: string | null;
  last_event_at: string | null;
}

interface BillingEventRow {
  id: string;
  org_id: string;
  provider: string;
  event_type: string;
  external_id: string;
  status: string;
  received_at: string;
  processed_at: string | null;
}

function config(): AsaasConfig {
  const apiKey = process.env.ASAAS_API_KEY?.trim() || null;
  const env = (process.env.ASAAS_ENV?.trim() || "sandbox").toLowerCase();
  const fallbackBase =
    env === "production"
      ? "https://api.asaas.com/v3"
      : "https://sandbox.asaas.com/api/v3";
  const baseUrl = (process.env.ASAAS_BASE_URL?.trim() || fallbackBase).replace(
    /\/+$/,
    "",
  );
  return {
    apiKey,
    baseUrl,
    webhookToken: process.env.ASAAS_WEBHOOK_TOKEN?.trim() || null,
    companyDocument: process.env.ASAAS_COMPANY_DOCUMENT?.trim() || null,
    mock: !apiKey,
  };
}

function appUrl(): string {
  return (process.env.APP_URL?.trim() || DEFAULT_APP_URL).replace(/\/+$/, "");
}

function parseStatus(value: string): BillingStatus {
  return STATUSES.includes(value as BillingStatus)
    ? (value as BillingStatus)
    : "trial";
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : null;
}

function asObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function loadOrg(orgId: string): BillingOrgRow {
  const row = getDb()
    .prepare(
      `SELECT o.id, o.plan, o.billing_status, o.asaas_customer_id,
              o.asaas_subscription_id, o.billing_checkout_url, o.trial_ends_at,
              o.billing_started_at,
              (SELECT MAX(e.received_at)
                 FROM billing_events e
                WHERE e.org_id = o.id) AS last_event_at
         FROM organizations o
        WHERE o.id = ?`,
    )
    .get(orgId) as unknown as BillingOrgRow | undefined;
  if (!row) throw notFound("Organização não encontrada");
  return row;
}

export function getBillingStatus(orgId: string): BillingStatusResponse {
  const cfg = config();
  const org = loadOrg(orgId);
  return {
    orgId: org.id,
    status: parseStatus(org.billing_status),
    provider: cfg.mock ? "mock" : "asaas",
    plan: org.plan,
    monthlyFeeCents: getOrgSummary(orgId).monthlyFeeCents,
    trialEndsAt: org.trial_ends_at,
    customerId: org.asaas_customer_id,
    subscriptionId: org.asaas_subscription_id,
    checkoutUrl: org.billing_checkout_url,
    lastEventAt: org.last_event_at,
    mock: cfg.mock,
  };
}

export function listBillingEvents(orgId: string): BillingEvent[] {
  const rows = getDb()
    .prepare(
      `SELECT id, org_id, provider, event_type, external_id, status,
              received_at, processed_at
         FROM billing_events
        WHERE org_id = ?
        ORDER BY received_at DESC, id DESC
        LIMIT 50`,
    )
    .all(orgId) as unknown as BillingEventRow[];

  return rows.map((row) => ({
    id: row.id,
    orgId: row.org_id,
    provider: row.provider === "mock" ? "mock" : "asaas",
    eventType: row.event_type,
    externalId: row.external_id,
    status: row.status,
    receivedAt: row.received_at,
    processedAt: row.processed_at,
  }));
}

function firstEmailRecipient(orgId: string): string | null {
  const row = getDb()
    .prepare("SELECT recipients_json FROM email_settings WHERE org_id = ?")
    .get(orgId) as unknown as { recipients_json: string } | undefined;
  if (!row?.recipients_json) return null;
  try {
    const parsed = JSON.parse(row.recipients_json) as unknown;
    if (!Array.isArray(parsed)) return null;
    const email = parsed.find(
      (value): value is string => typeof value === "string" && value.includes("@"),
    );
    return email ?? null;
  } catch {
    return null;
  }
}

async function asaasRequest<T>(
  cfg: AsaasConfig,
  path: string,
  body: Record<string, unknown>,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${cfg.baseUrl}${path}`, {
      method: "POST",
      headers: {
        access_token: cfg.apiKey ?? "",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
  } catch (error) {
    throw new ApiError(
      502,
      "billing_error",
      `Falha ao conectar ao Asaas: ${(error as Error).message}`,
    );
  }

  const text = await response.text();
  let payload: unknown = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = text;
  }

  if (!response.ok) {
    const errorBody = asObject(payload);
    const errors = errorBody?.errors;
    const firstError = Array.isArray(errors) ? asObject(errors[0]) : null;
    const message =
      asString(firstError?.description) ??
      asString(errorBody?.message) ??
      `Asaas respondeu HTTP ${response.status}`;
    throw new ApiError(502, "billing_error", message, payload);
  }

  return payload as T;
}

function updateOrgBilling(
  orgId: string,
  values: {
    status: BillingStatus;
    customerId: string | null;
    subscriptionId: string | null;
    checkoutUrl: string | null;
    trialEndsAt: string | null;
    billingStartedAt: string | null;
  },
): void {
  getDb()
    .prepare(
      `UPDATE organizations
          SET billing_status = ?, asaas_customer_id = ?, asaas_subscription_id = ?,
              billing_checkout_url = ?, trial_ends_at = ?, billing_started_at = ?
        WHERE id = ?`,
    )
    .run(
      values.status,
      values.customerId,
      values.subscriptionId,
      values.checkoutUrl,
      values.trialEndsAt,
      values.billingStartedAt,
      orgId,
    );
}

export async function createCheckout(
  orgId: string,
  input: CreateCheckoutRequest,
): Promise<CreateCheckoutResponse> {
  const cfg = config();
  const org = getOrgSummary(orgId);
  const current = loadOrg(orgId);

  if (
    !cfg.mock &&
    current.asaas_customer_id &&
    current.asaas_subscription_id &&
    (current.billing_status === "trial" ||
      current.billing_status === "active" ||
      current.billing_status === "past_due")
  ) {
    return {
      provider: "asaas",
      mock: false,
      checkoutUrl: current.billing_checkout_url,
      customerId: current.asaas_customer_id,
      subscriptionId: current.asaas_subscription_id,
      status: parseStatus(current.billing_status),
    };
  }

  if (cfg.mock) {
    const customerId = `mock_cus_${orgId}`;
    const subscriptionId = `mock_sub_${orgId}`;
    const checkoutUrl = `${appUrl()}/app/ajustes?billing=mock`;
    updateOrgBilling(orgId, {
      status: "mock",
      customerId,
      subscriptionId,
      checkoutUrl,
      trialEndsAt: null,
      billingStartedAt: null,
    });
    return {
      provider: "mock",
      mock: true,
      checkoutUrl,
      customerId,
      subscriptionId,
      status: "mock",
    };
  }

  const document =
    input.document?.replace(/\D/g, "") || cfg.companyDocument?.replace(/\D/g, "");
  if (!document) {
    throw unprocessable("Informe o CPF/CNPJ para emitir a cobrança no Asaas");
  }
  const email = input.email?.trim() || firstEmailRecipient(orgId);
  if (!email) {
    throw unprocessable("Informe o e-mail de cobrança para emitir a fatura no Asaas");
  }
  if (org.monthlyFeeCents <= 0) {
    throw unprocessable("Esta organização não tem mensalidade para cobrar");
  }

  const customer = await asaasRequest<{ id?: string }>(cfg, "/customers", {
    name: org.name,
    cpfCnpj: document,
    email,
    externalReference: orgId,
  });
  const customerId = asString(customer.id);
  if (!customerId) {
    throw new ApiError(502, "billing_error", "Asaas não retornou o cliente criado");
  }

  const subscription = await asaasRequest<{ id?: string }>(
    cfg,
    "/subscriptions",
    {
      customer: customerId,
      billingType: "UNDEFINED",
      value: org.monthlyFeeCents / 100,
      nextDueDate: todayISO(),
      cycle: "MONTHLY",
      description: `Farol Amigo — plano ${input.plan ?? org.plan}`,
      externalReference: orgId,
    },
  );
  const subscriptionId = asString(subscription.id);
  if (!subscriptionId) {
    throw new ApiError(
      502,
      "billing_error",
      "Asaas não retornou a assinatura criada",
    );
  }

  const trialEndsAt = addDays(todayISO(), 14);
  updateOrgBilling(orgId, {
    status: "trial",
    customerId,
    subscriptionId,
    checkoutUrl: null,
    trialEndsAt,
    billingStartedAt: nowISO(),
  });

  return {
    provider: "asaas",
    mock: false,
    checkoutUrl: null,
    customerId,
    subscriptionId,
    status: "trial",
  };
}

function findOrg(candidates: (string | null)[]): string | null {
  const db = getDb();
  for (const candidate of candidates) {
    if (!candidate) continue;
    const row = db
      .prepare(
        `SELECT id FROM organizations
          WHERE id = ? OR asaas_customer_id = ?
          LIMIT 1`,
      )
      .get(candidate, candidate) as unknown as { id: string } | undefined;
    if (row) return row.id;
  }
  return null;
}

export function processAsaasWebhook(
  payload: unknown,
  token: string | undefined,
): { ok: true; duplicate?: true } {
  const cfg = config();
  if (cfg.webhookToken) {
    if (token !== cfg.webhookToken) {
      throw unauthorized("Token do webhook inválido");
    }
  } else if (process.env.NODE_ENV === "production") {
    throw unauthorized("ASAAS_WEBHOOK_TOKEN não configurado");
  }

  const body = asObject(payload);
  if (!body) throw badRequest("Payload de webhook inválido");

  const event = asString(body.event);
  if (!event) throw badRequest("Evento do webhook ausente");

  const payment = asObject(body.payment);
  const subscription = asObject(body.subscription);
  const externalId =
    asString(body.id) ??
    asString(payment?.id) ??
    asString(subscription?.id);
  if (!externalId) throw badRequest("Identificador do evento ausente");

  const orgId = findOrg([
    asString(payment?.externalReference),
    asString(subscription?.externalReference),
    asString(payment?.customer),
    asString(subscription?.customer),
  ]);
  if (!orgId) return { ok: true };

  const mapped = EVENT_STATUS[event] ?? null;
  const status = mapped ?? "ignored";
  const timestamp = nowISO();
  const provider = cfg.mock ? "mock" : "asaas";

  const result = getDb()
    .prepare(
      `INSERT OR IGNORE INTO billing_events
         (id, org_id, provider, event_type, external_id, status, payload_json,
          received_at, processed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      `bev_${randomUUID()}`,
      orgId,
      provider,
      event,
      externalId,
      status,
      JSON.stringify(payload),
      timestamp,
      timestamp,
    );

  if (Number(result.changes) === 0) {
    return { ok: true, duplicate: true };
  }

  if (mapped) {
    const customerId =
      asString(payment?.customer) ?? asString(subscription?.customer);
    const subscriptionId =
      asString(subscription?.id) ?? asString(payment?.subscription);
    getDb()
      .prepare(
        `UPDATE organizations
            SET billing_status = ?,
                billing_started_at = CASE
                  WHEN ? = 'active' THEN COALESCE(billing_started_at, ?)
                  ELSE billing_started_at
                END,
                asaas_customer_id = COALESCE(?, asaas_customer_id),
                asaas_subscription_id = COALESCE(?, asaas_subscription_id)
          WHERE id = ?`,
      )
      .run(mapped, mapped, timestamp, customerId, subscriptionId, orgId);
  }

  return { ok: true };
}
