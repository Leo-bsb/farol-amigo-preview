/**
 * Testes puros do motor de abordagem.
 *
 * Não usa banco: valida normalização de telefone, link `wa.me`, copy por motivo
 * e o resumo da campanha. Uso: `npm run qa:outreach`.
 */

import assert from "node:assert/strict";
import type { QueueItem, ReasonCode } from "../../shared/contracts.js";
import {
  buildOutreach,
  campaignFrom,
  normalizePhone,
  whatsappUrl,
  type OutreachInput,
} from "../src/services/outreach.js";
import { NICHES } from "../../shared/niches.js";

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

const BASE: OutreachInput = {
  name: "Marina Souza",
  phone: "(41) 99999-8888",
  unitName: "Academia Movimento",
  planName: "Mensal",
  planValueCents: 14_900,
  className: "Musculação Noite",
  modality: "Musculação",
  classSchedule: "Terça, 19:00",
  classWeekday: 2,
  classStartTime: "19:00",
  instructor: "Rafa",
  riskBand: "high",
  topReason: {
    code: "recency",
    label: "Sem aparecer",
    detail: "Última visita há 24 dias",
    points: 24,
  },
  reasons: [],
  daysSinceLastVisit: 24,
  attendance30d: 3,
  tenureDays: 220,
  valueAtRiskCents: 44_700,
  script: "Você era fiel à turma das 19h. Aconteceu algo que te afastou?",
};

const REASONS: { code: ReasonCode; label: string; detail: string; tone: string }[] = [
  { code: "recency", label: "Sem aparecer", detail: "Última visita há 24 dias", tone: "warm" },
  {
    code: "frequency_drop",
    label: "Queda de frequência",
    detail: "de 2,3 para 0,7 visitas por semana",
    tone: "practical",
  },
  {
    code: "payment",
    label: "Mensalidade em aberto",
    detail: "1 parcela em aberto desde 12/11/2026",
    tone: "direct",
  },
  { code: "tenure", label: "Pouco tempo de casa", detail: "45 dias desde a matrícula", tone: "warm" },
  {
    code: "schedule_change",
    label: "Mudança de horário",
    detail: "Matrícula encerrada nos últimos 21 dias",
    tone: "practical",
  },
  {
    code: "assessment",
    label: "Avaliação vencida",
    detail: "Última avaliação há 130 dias",
    tone: "direct",
  },
  {
    code: "combo",
    label: "Risco combinado",
    detail: "Atraso de pagamento + queda de 62% na frequência",
    tone: "urgent",
  },
];

check("normalizePhone aceita máscara, DDI e zero de operadora", () => {
  assert.equal(normalizePhone("(41) 99999-8888"), "5541999998888");
  assert.equal(normalizePhone("+55 41 99999-8888"), "5541999998888");
  assert.equal(normalizePhone("41999998888"), "5541999998888");
  assert.equal(normalizePhone("041 99999-8888"), "5541999998888");
  assert.equal(normalizePhone("11 3333-4444"), "551133334444");
  assert.equal(normalizePhone("5541999998888"), "5541999998888");
  assert.equal(normalizePhone("55999998888"), "5555999998888");
});

check("normalizePhone rejeita números implausíveis", () => {
  assert.equal(normalizePhone(""), null);
  assert.equal(normalizePhone(null), null);
  assert.equal(normalizePhone("123"), null);
  assert.equal(normalizePhone("0800 123 4567"), null);
  assert.equal(normalizePhone("sem telefone"), null);
});

check("whatsappUrl codifica a mensagem e usa o número internacional", () => {
  const url = whatsappUrl("(41) 99999-8888", "Olá, tudo bem? & teste");
  assert.ok(url);
  assert.ok(url.startsWith("https://wa.me/5541999998888?text="));
  assert.equal(new URL(url).searchParams.get("text"), "Olá, tudo bem? & teste");
  assert.equal(whatsappUrl("123", "oi"), null);
});

for (const reason of REASONS) {
  check(`plano de ${reason.code}`, () => {
    const plan = buildOutreach({
      ...BASE,
      topReason: {
        code: reason.code,
        label: reason.label,
        detail: reason.detail,
        points: 20,
      },
      reasons: [
        {
          code: reason.code,
          label: reason.label,
          detail: reason.detail,
          points: 20,
        },
      ],
    });

    assert.equal(plan.tone, reason.tone);
    assert.equal(plan.channel, "whatsapp");
    assert.ok(plan.strategy.length > 0, "estratégia vazia");
    assert.ok(plan.angle.length > 40, "ângulo curto demais");
    assert.ok(plan.offer.length > 0, "oferta vazia");
    assert.ok(plan.nextStep.length > 0, "próximo passo vazio");
    assert.ok(plan.bestTime.includes("Terça"), "melhor horário deve usar a turma");
    assert.ok(plan.objections.length >= 3, "poucas objeções");
    assert.ok(plan.followUp.length >= 3, "poucos passos de follow-up");
    assert.ok(plan.whatsappMessage.includes("Marina"), "mensagem sem o primeiro nome");
    assert.ok(plan.whatsappMessage.length >= 120, "mensagem curta demais");
    assert.ok(plan.whatsappMessage.length <= 700, "mensagem longa demais para WhatsApp");
    assert.ok(plan.whatsappUrl?.startsWith("https://wa.me/5541999998888?text="));
    assert.ok(plan.whatsappUrl);
    assert.equal(new URL(plan.whatsappUrl).searchParams.get("text"), plan.whatsappMessage);
  });
}

check("motivos diferentes geram mensagens diferentes", () => {
  const messages = new Set(
    REASONS.map((reason) =>
      buildOutreach({
        ...BASE,
        topReason: { code: reason.code, label: reason.label, detail: reason.detail, points: 20 },
      }).whatsappMessage,
    ),
  );
  assert.equal(messages.size, REASONS.length);
});

check("academia e escola usam vocabulário próprio", () => {
  const assessment = {
    code: "assessment" as const,
    label: "Avaliação vencida",
    detail: "Última avaliação há 130 dias",
    points: 20,
  };

  const academia = buildOutreach({
    ...BASE,
    niche: NICHES.academia,
    topReason: assessment,
  });
  assert.ok(academia.whatsappMessage.toLowerCase().includes("reavaliação física"));
  assert.ok(academia.strategy.toLowerCase().includes("reavaliação física"));

  const escola = buildOutreach({
    ...BASE,
    niche: NICHES.escola,
    topReason: assessment,
  });
  assert.ok(escola.whatsappMessage.toLowerCase().includes("teste de nível"));
  assert.ok(escola.strategy.toLowerCase().includes("teste de nível"));
  assert.ok(!escola.whatsappMessage.toLowerCase().includes("reavaliação física"));

  const escolaTenure = buildOutreach({
    ...BASE,
    niche: NICHES.escola,
    topReason: {
      code: "tenure",
      label: "Pouco tempo de casa",
      detail: "45 dias desde a matrícula",
      points: 20,
    },
  });
  assert.ok(escolaTenure.whatsappMessage.includes("professor"));
});

check("telefone inválido cai para ligação sem link", () => {
  const plan = buildOutreach({ ...BASE, phone: "123" });
  assert.equal(plan.whatsappUrl, null);
  assert.equal(plan.channel, "ligacao");
  assert.ok(plan.callScript.length > 0);
});

check("campanha agrega valor e motivo dominante", () => {
  const items = [
    {
      id: "a",
      topReason: { code: "recency", label: "Sem aparecer", detail: "", points: 20 },
      valueAtRiskCents: 30_000,
    },
    {
      id: "b",
      topReason: { code: "recency", label: "Sem aparecer", detail: "", points: 20 },
      valueAtRiskCents: 20_000,
    },
    {
      id: "c",
      topReason: { code: "payment", label: "Mensalidade em aberto", detail: "", points: 20 },
      valueAtRiskCents: 10_000,
    },
  ] as unknown as QueueItem[];

  const campaign = campaignFrom(items);
  assert.equal(campaign.totalStudents, 3);
  assert.equal(campaign.totalValueAtRiskCents, 60_000);
  assert.equal(campaign.byReason.length, 2);
  assert.equal(campaign.byReason[0]?.code, "recency");
  assert.equal(campaign.byReason[0]?.students, 2);
  assert.ok(campaign.headline.includes("3 alunos mapeados"));
  assert.equal(campaign.steps.length, 5);
});

check("campanha vazia não inventa números", () => {
  const campaign = campaignFrom([]);
  assert.equal(campaign.totalStudents, 0);
  assert.equal(campaign.totalValueAtRiskCents, 0);
  assert.equal(campaign.byReason.length, 0);
  assert.ok(campaign.headline.includes("Nenhum aluno"));
});

console.log(
  failures === 0
    ? "\nAbordagem: todos os testes passaram."
    : `\n${failures} teste(s) falharam.`,
);
if (failures > 0) process.exitCode = 1;
