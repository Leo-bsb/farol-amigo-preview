/**
 * Teste determinístico da cobrança do Farol (Asaas em modo mock).
 *
 * Usa um banco temporário (FAROL_DB_PATH), roda o seed completo e verifica
 * checkout mock, webhook de pagamento e idempotência — sem nenhuma rede.
 *
 * Uso: npx tsx server/scripts/test-billing.ts
 */

import { rmSync } from "node:fs";
import { join } from "node:path";

const dbPath = join(
  process.env.TEMP ?? process.cwd(),
  `farol-billing-${Date.now()}-${Math.random().toString(16).slice(2)}.db`,
);

process.env.FAROL_DB_PATH = dbPath;
process.env.SCHEDULER = "off";
delete process.env.ASAAS_API_KEY;
delete process.env.ASAAS_WEBHOOK_TOKEN;
delete process.env.ASAAS_BASE_URL;

const { closeDb, migrate } = await import("../src/db/client.js");
const { runSeed } = await import("../src/db/seed.js");
const { ApiError } = await import("../src/lib/http.js");
const {
  createCheckout,
  getBillingStatus,
  listBillingEvents,
  processAsaasWebhook,
} = await import("../src/services/asaas.js");

const ACAD = "acad-movimento";

let failures = 0;

function check(name: string, condition: boolean, detail: string): void {
  if (condition) {
    console.log(`PASS  ${name} — ${detail}`);
    return;
  }
  failures += 1;
  console.log(`FAIL  ${name} — ${detail}`);
}

try {
  migrate();
  runSeed({ announce: false });

  const initial = getBillingStatus(ACAD);
  check(
    "sem ASAAS_API_KEY a cobrança é mock",
    initial.mock === true && initial.provider === "mock",
    `status ${initial.status} · plano ${initial.plan}`,
  );

  const checkout = await createCheckout(ACAD, {});
  check(
    "checkout mock não chama o Asaas",
    checkout.mock === true &&
      checkout.provider === "mock" &&
      checkout.status === "mock" &&
      checkout.customerId === `mock_cus_${ACAD}` &&
      checkout.subscriptionId === `mock_sub_${ACAD}` &&
      checkout.checkoutUrl?.includes("billing=mock") === true,
    `${checkout.customerId} · ${checkout.checkoutUrl}`,
  );

  const afterCheckout = getBillingStatus(ACAD);
  check(
    "status da org vira mock após o checkout",
    afterCheckout.status === "mock" &&
      afterCheckout.customerId === `mock_cus_${ACAD}` &&
      afterCheckout.subscriptionId === `mock_sub_${ACAD}`,
    `status ${afterCheckout.status}`,
  );

  const payload = {
    id: "evt_qa_payment_received",
    event: "PAYMENT_RECEIVED",
    payment: {
      id: "pay_qa_001",
      customer: `mock_cus_${ACAD}`,
      externalReference: ACAD,
    },
  };

  const first = processAsaasWebhook(payload, undefined);
  const active = getBillingStatus(ACAD);
  const events = listBillingEvents(ACAD);
  check(
    "webhook PAYMENT_RECEIVED ativa a org",
    first.ok === true &&
      active.status === "active" &&
      active.lastEventAt !== null,
    `status ${active.status} · ${events.length} evento(s)`,
  );
  check(
    "evento fica registrado no histórico",
    events.length === 1 &&
      events[0]?.externalId === payload.id &&
      events[0]?.eventType === "PAYMENT_RECEIVED" &&
      events[0]?.status === "active",
    events[0] ? `${events[0].eventType} · ${events[0].status}` : "sem eventos",
  );

  const repeated = processAsaasWebhook(payload, undefined);
  check(
    "evento repetido é idempotente",
    repeated.ok === true &&
      repeated.duplicate === true &&
      listBillingEvents(ACAD).length === events.length,
    `${listBillingEvents(ACAD).length} evento(s) após repetição`,
  );

  process.env.ASAAS_WEBHOOK_TOKEN = "segredo-qa";
  let rejected = false;
  let statusCode = 0;
  try {
    processAsaasWebhook(
      { ...payload, id: "evt_qa_wrong_token" },
      "token-errado",
    );
  } catch (error) {
    rejected = error instanceof ApiError;
    if (error instanceof ApiError) statusCode = error.status;
  }
  check(
    "webhook com token errado é recusado",
    rejected && statusCode === 401,
    `status HTTP ${statusCode}`,
  );

  const withToken = processAsaasWebhook(
    { ...payload, id: "evt_qa_right_token" },
    "segredo-qa",
  );
  check(
    "webhook com token correto é aceito",
    withToken.ok === true && listBillingEvents(ACAD).length === 2,
    `${listBillingEvents(ACAD).length} evento(s)`,
  );

  const overdue = processAsaasWebhook(
    {
      id: "evt_qa_overdue",
      event: "PAYMENT_OVERDUE",
      payment: { id: "pay_qa_002", externalReference: ACAD },
    },
    "segredo-qa",
  );
  check(
    "PAYMENT_OVERDUE marca past_due",
    overdue.ok === true && getBillingStatus(ACAD).status === "past_due",
    `status ${getBillingStatus(ACAD).status}`,
  );
} catch (error) {
  failures += 1;
  console.error("Teste de cobrança interrompido:", error);
} finally {
  delete process.env.ASAAS_WEBHOOK_TOKEN;
  try {
    closeDb();
  } catch {
    // banco já fechado
  }
  for (const suffix of ["", "-wal", "-shm"]) {
    rmSync(`${dbPath}${suffix}`, { force: true });
  }
}

console.log(
  failures === 0
    ? "\nCobrança (Asaas mock): todos os testes passaram."
    : `\n${failures} teste(s) falharam.`,
);
if (failures > 0) process.exitCode = 1;
