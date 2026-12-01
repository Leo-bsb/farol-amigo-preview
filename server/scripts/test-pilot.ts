/**
 * Teste puro do kit piloto de abordagem.
 * Uso: `npm run qa:pilot`.
 */

import assert from "node:assert/strict";
import { buildPilotKit, PILOT_PLAN_NOTE } from "../src/services/pilot-message.js";

let failures = 0;

function check(name: string, run: () => void): void {
  try {
    run();
    console.log(`PASS  ${name}`);
  } catch (error) {
    failures += 1;
    console.error(`FAIL  ${name} — ${error instanceof Error ? error.message : String(error)}`);
  }
}

const kit = buildPilotKit({
  academy: "Academia Movimento",
  contact: "Marina",
  city: "Curitiba",
  students: 400,
  ticketCents: 14_900,
  churnPct: 4,
  planCents: 29_700,
});

check("métricas do prospect", () => {
  assert.equal(kit.metrics.lostStudents, 16);
  assert.equal(kit.metrics.lostRevenueCents, 238_400);
  assert.equal(kit.metrics.studentsToPay, 2);
  assert.equal(kit.metrics.coveragePct, 50);
});

check("WhatsApp personaliza academia, contato e números", () => {
  assert.ok(kit.whatsapp.includes("Marina"));
  assert.ok(kit.whatsapp.includes("Academia Movimento"));
  assert.ok(kit.whatsapp.includes("Curitiba"));
  assert.ok(kit.whatsapp.includes("16"));
  assert.ok(kit.whatsapp.includes("R$"));
  assert.ok(kit.whatsapp.includes("15 minutos"));
  assert.ok(!/undefined|NaN/.test(kit.whatsapp));
});

check("follow-up e e-mail prontos", () => {
  assert.ok(kit.followUp.includes("Marina"));
  assert.ok(kit.followUp.includes("terça") || kit.followUp.includes("ter"));
  assert.ok(kit.emailSubject.includes("Academia Movimento"));
  assert.ok(kit.emailSubject.includes("R$"));
  assert.ok(kit.emailBody.includes("CSV"));
  assert.ok(kit.emailBody.includes("sem mandar mensagem"));
  assert.ok(!/undefined|NaN/.test(kit.emailBody));
});

check("one-liner e nota de payback", () => {
  assert.ok(kit.oneLiner.includes("Academia Movimento"));
  assert.ok(kit.oneLiner.includes("16"));
  const note = PILOT_PLAN_NOTE(29_700, 14_900);
  assert.ok(note.includes("2 aluno"));
  assert.ok(note.includes("R$"));
});

check("fallbacks não quebram a mensagem", () => {
  const fallback = buildPilotKit({
    academy: "  ",
    contact: "",
    students: 0,
    ticketCents: 0,
    churnPct: 0,
  });
  assert.ok(fallback.whatsapp.length > 100);
  assert.ok(!/undefined|NaN/.test(fallback.whatsapp));
  assert.ok(fallback.metrics.studentsToPay >= 1);
});

console.log(
  failures === 0 ? "\nPiloto: todos os testes passaram." : `\n${failures} teste(s) falharam.`,
);
if (failures > 0) process.exitCode = 1;
