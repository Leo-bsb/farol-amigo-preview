import type {
  ReasonCode,
  RiskBand,
  RiskReason,
  ScoreBreakdownItem,
  ScoreWeights,
} from "../../../shared/contracts.js";
import { getDb, inTransaction } from "../db/client.js";
import {
  addDays,
  clamp,
  diffDays,
  formatDateBR,
  formatDecimal,
  formatTimeLabel,
  nowISO,
  todayISO,
} from "../lib/format.js";
import { NICHES } from "../../../shared/niches.js";
import { getNiche } from "./niche.js";

export interface OrgSettings {
  weights: ScoreWeights;
  comboMultiplier: number;
  high: number;
  mid: number;
}

export const DEFAULT_WEIGHTS: ScoreWeights = { ...NICHES.academia.defaultWeights };

export const DEFAULT_SETTINGS: OrgSettings = {
  weights: { ...NICHES.academia.defaultWeights },
  comboMultiplier: NICHES.academia.comboMultiplier,
  high: NICHES.academia.defaultThresholds.high,
  mid: NICHES.academia.defaultThresholds.mid,
};

export interface StoredScorePayload {
  reasons: RiskReason[];
  script: string;
  topCode: ReasonCode;
  breakdown: ScoreBreakdownItem[];
}

export interface ComputedStudentScore extends StoredScorePayload {
  score: number;
  band: RiskBand;
  valueAtRiskCents: number;
}

interface SettingsRow {
  weights_json: string;
  combo_multiplier: number;
  high_threshold: number;
  mid_threshold: number;
}

interface StudentRow {
  id: string;
  plan_value_cents: number;
  joined_at: string;
  status: string;
}

interface EnrollmentRow {
  class_id: string;
  started_at: string;
  ended_at: string | null;
  name: string;
  weekday: number;
  start_time: string;
  modality: string;
}

interface CountRow {
  total: number;
}

const REASON_META: Record<ReasonCode, { label: string; max: keyof ScoreWeights }> = {
  recency: { label: "Sem aparecer", max: "recency" },
  frequency_drop: { label: "Queda de frequência", max: "frequencyDrop" },
  payment: { label: "Mensalidade em aberto", max: "payment" },
  tenure: { label: "Pouco tempo de casa", max: "tenure" },
  schedule_change: { label: "Mudança de horário", max: "scheduleChange" },
  assessment: { label: "Avaliação vencida", max: "assessment" },
  combo: { label: "Risco combinado", max: "payment" },
};

export function loadSettings(orgId: string): OrgSettings {
  const niche = getNiche(orgId);
  const defaults = niche.defaultWeights;
  const row = getDb()
    .prepare("SELECT * FROM settings WHERE org_id = ?")
    .get(orgId) as unknown as SettingsRow | undefined;

  if (!row) {
    return {
      weights: { ...defaults },
      comboMultiplier: niche.comboMultiplier,
      high: niche.defaultThresholds.high,
      mid: niche.defaultThresholds.mid,
    };
  }

  const parsed = JSON.parse(row.weights_json) as Partial<ScoreWeights>;
  return {
    weights: {
      recency: Number(parsed.recency ?? defaults.recency),
      frequencyDrop: Number(parsed.frequencyDrop ?? defaults.frequencyDrop),
      payment: Number(parsed.payment ?? defaults.payment),
      tenure: Number(parsed.tenure ?? defaults.tenure),
      scheduleChange: Number(parsed.scheduleChange ?? defaults.scheduleChange),
      assessment: Number(parsed.assessment ?? defaults.assessment),
    },
    comboMultiplier: row.combo_multiplier,
    high: row.high_threshold,
    mid: row.mid_threshold,
  };
}

function roundPoints(value: number): number {
  return Math.round(value * 10) / 10;
}

function bandFor(score: number, settings: OrgSettings): RiskBand {
  if (score >= settings.high) return "high";
  if (score >= settings.mid) return "mid";
  return "low";
}

function valueAtRiskFor(band: RiskBand, planValueCents: number): number {
  if (band === "high") return planValueCents * 3;
  if (band === "mid") return planValueCents * 2;
  return planValueCents;
}

interface ScriptContext {
  classTime: string | null;
  baselineWeekly: number;
  recentWeekly: number;
  oldestDueDate: string | null;
  tenureDays: number;
  assessmentDays: number;
  dropPct: number;
  hasRisk: boolean;
}

function buildScript(code: ReasonCode, context: ScriptContext): string {
  if (!context.hasRisk) {
    return "Frequência e pagamentos em dia. Bom momento para um contato de relacionamento.";
  }

  const hour = context.classTime ? formatTimeLabel(context.classTime) : "19h";

  switch (code) {
    case "recency":
      return `Você era fiel à turma das ${hour}. Aconteceu algo que te afastou? Essa semana o horário está mais livre.`;
    case "frequency_drop": {
      const before = formatDecimal(context.baselineWeekly);
      const after = context.recentWeekly < 0.1 ? "nenhuma" : formatDecimal(context.recentWeekly);
      return `Notei que você vinha ${before} vezes por semana e caiu para ${after} nas últimas três semanas. O que mudou? Consigo te encaixar em outro horário.`;
    }
    case "payment":
      return `Sua mensalidade está em aberto desde ${
        context.oldestDueDate ? formatDateBR(context.oldestDueDate) : "o mês passado"
      }. Antes de virar negativação, vamos resolver juntos hoje?`;
    case "tenure":
      return `Você começou há ${context.tenureDays} dias. É justamente agora que a maioria trava. Vamos marcar sua avaliação e ajustar o plano?`;
    case "schedule_change":
      return "Vi que você trocou de horário. Quer que eu te realoque numa turma que combine melhor com sua rotina?";
    case "assessment":
      return `Sua reavaliação está vencida há ${context.assessmentDays} dias. Sem ela, o plano perde efeito. Consigo te encaixar esta semana.`;
    case "combo":
      return `Percebi que você parou de vir e a mensalidade atrasou. Isso costuma ser sinal de rotina apertada, não de desistência. Como está sua semana?`;
  }
}

export function computeStudentScore(
  orgId: string,
  studentId: string,
  settings: OrgSettings = loadSettings(orgId),
  reference: string = todayISO(),
): ComputedStudentScore | null {
  const db = getDb();
  const student = db
    .prepare("SELECT id, plan_value_cents, joined_at, status FROM students WHERE id = ? AND org_id = ?")
    .get(studentId, orgId) as unknown as StudentRow | undefined;

  if (!student || student.status !== "active") return null;

  const weights = settings.weights;
  const daysSinceJoin = Math.max(0, diffDays(student.joined_at, reference));

  const lastVisitRow = db
    .prepare("SELECT MAX(date) AS last FROM attendance WHERE student_id = ? AND present = 1")
    .get(studentId) as unknown as { last: string | null } | undefined;
  const lastVisit = lastVisitRow?.last ?? null;

  const recentStart = addDays(reference, -21);
  const baselineStart = addDays(reference, -111);
  const baselineEnd = addDays(reference, -21);

  const baselineRow = db
    .prepare(
      "SELECT COUNT(*) AS total FROM attendance WHERE student_id = ? AND present = 1 AND date >= ? AND date < ?",
    )
    .get(studentId, baselineStart, baselineEnd) as unknown as CountRow;
  const recentRow = db
    .prepare(
      "SELECT COUNT(*) AS total FROM attendance WHERE student_id = ? AND present = 1 AND date > ? AND date <= ?",
    )
    .get(studentId, recentStart, reference) as unknown as CountRow;

  const overdueRows = db
    .prepare(
      "SELECT due_date FROM payments WHERE student_id = ? AND paid_at IS NULL AND due_date < ? ORDER BY due_date ASC",
    )
    .all(studentId, reference) as unknown as { due_date: string }[];

  const enrollments = db
    .prepare(
      `SELECT e.class_id, e.started_at, e.ended_at, c.name, c.weekday, c.start_time, c.modality
         FROM enrollments e
         JOIN classes c ON c.id = e.class_id
        WHERE e.student_id = ?
        ORDER BY e.started_at ASC`,
    )
    .all(studentId) as unknown as EnrollmentRow[];

  const assessmentRow = db
    .prepare("SELECT MAX(date) AS last FROM assessments WHERE student_id = ?")
    .get(studentId) as unknown as { last: string | null } | undefined;
  const lastAssessment = assessmentRow?.last ?? null;

  /* 1. Recência ------------------------------------------------------- */
  const recencyAnchor = lastVisit ?? student.joined_at;
  const recencyDays = Math.max(0, diffDays(recencyAnchor, reference));
  const recencyPoints = weights.recency * clamp(recencyDays / 30, 0, 1);

  /* 2. Queda de frequência ------------------------------------------- */
  const baselineCount = Number(baselineRow?.total ?? 0);
  const recentCount = Number(recentRow?.total ?? 0);
  const baselinePer21 = (baselineCount * 21) / 90;
  const hasHistory = daysSinceJoin >= 30;
  const drop =
    hasHistory && baselinePer21 > 0
      ? clamp((baselinePer21 - recentCount) / baselinePer21, 0, 1)
      : 0;
  const dropPoints = weights.frequencyDrop * drop;

  /* 3. Pagamento ------------------------------------------------------ */
  let paymentFactor = 0;
  if (overdueRows.length === 1) {
    const overdueDays = Math.max(0, diffDays(overdueRows[0]?.due_date ?? reference, reference));
    paymentFactor = overdueDays <= 30 ? 10 / 15 : 1;
  } else if (overdueRows.length >= 2) {
    paymentFactor = 1;
  }
  const paymentPoints = weights.payment * paymentFactor;

  /* 4. Tempo de casa -------------------------------------------------- */
  const tenurePoints = daysSinceJoin < 90 ? weights.tenure * (1 - daysSinceJoin / 90) : 0;

  /* 5. Instabilidade de horário --------------------------------------- */
  const endedRecently = enrollments.some((row) => {
    if (!row.ended_at) return false;
    const sinceEnd = diffDays(row.ended_at, reference);
    return sinceEnd >= 0 && sinceEnd <= 21;
  });
  const newEnrollments = enrollments.filter((row) => {
    if (row.ended_at) return false;
    const sinceStart = diffDays(row.started_at, reference);
    return sinceStart >= 0 && sinceStart <= 60;
  }).length;
  const scheduleCandidate = endedRecently || newEnrollments >= 2;
  const schedulePoints = scheduleCandidate ? weights.scheduleChange : 0;

  /* 6. Avaliação ------------------------------------------------------ */
  let assessmentPoints = 0;
  if (!lastAssessment) {
    if (daysSinceJoin > 90) assessmentPoints = weights.assessment;
  } else if (diffDays(lastAssessment, reference) > 120) {
    assessmentPoints = weights.assessment;
  }

  const rawSum =
    recencyPoints + dropPoints + paymentPoints + tenurePoints + schedulePoints + assessmentPoints;
  const comboApplied = paymentFactor >= 10 / 15 && drop > 0.4;
  const multiplier = comboApplied ? settings.comboMultiplier : 1;
  const score = Math.round(clamp(rawSum * multiplier, 0, 100));
  const band = bandFor(score, settings);

  const reasons: RiskReason[] = [];
  const pushReason = (code: ReasonCode, detail: string, points: number): void => {
    if (points <= 0.05) return;
    reasons.push({ code, label: REASON_META[code].label, detail, points: roundPoints(points) });
  };

  const baselineWeekly = baselinePer21 / 3;
  const recentWeekly = recentCount / 3;
  const oldestDue = overdueRows[0]?.due_date ?? null;
  const lastEnrollment = [...enrollments].reverse().find((row) => !row.ended_at) ?? enrollments.at(-1);
  const assessmentDays = lastAssessment
    ? Math.max(0, diffDays(lastAssessment, reference))
    : Math.max(30, daysSinceJoin - 90);

  pushReason(
    "recency",
    lastVisit
      ? `Última visita há ${recencyDays} ${recencyDays === 1 ? "dia" : "dias"}`
      : `Nunca veio desde a matrícula (${recencyDays} dias)`,
    recencyPoints,
  );
  pushReason(
    "frequency_drop",
    `de ${formatDecimal(baselineWeekly)} para ${formatDecimal(recentWeekly)} visitas por semana`,
    dropPoints,
  );
  pushReason(
    "payment",
    overdueRows.length === 1
      ? `1 parcela em aberto desde ${formatDateBR(oldestDue ?? reference)}`
      : `${overdueRows.length} parcelas em aberto, a mais antiga desde ${formatDateBR(oldestDue ?? reference)}`,
    paymentPoints,
  );
  pushReason("tenure", `${daysSinceJoin} dias desde a matrícula`, tenurePoints);
  pushReason(
    "schedule_change",
    endedRecently
      ? "Matrícula encerrada nos últimos 21 dias"
      : `${newEnrollments} turmas iniciadas há menos de 60 dias`,
    schedulePoints,
  );
  pushReason(
    "assessment",
    lastAssessment
      ? `Última avaliação há ${assessmentDays} dias`
      : `Sem avaliação desde a matrícula (${daysSinceJoin} dias)`,
    assessmentPoints,
  );

  const hasRisk = rawSum > 0.05;

  let topCode: ReasonCode;
  let script: string;

  if (comboApplied) {
    topCode = "combo";
    const extra = Math.max(1, score - Math.round(rawSum));
    reasons.push({
      code: "combo",
      label: REASON_META.combo.label,
      detail: `Atraso de pagamento + queda de ${Math.round(drop * 100)}% na frequência`,
      points: extra,
    });
    script = buildScript("combo", {
      classTime: lastEnrollment?.start_time ?? null,
      baselineWeekly,
      recentWeekly,
      oldestDueDate: oldestDue,
      tenureDays: daysSinceJoin,
      assessmentDays,
      dropPct: drop,
      hasRisk,
    });
  } else {
    const top = reasons.reduce<RiskReason | null>(
      (best, reason) => (best && best.points >= reason.points ? best : reason),
      null,
    );
    topCode = top?.code ?? "recency";
    script = buildScript(topCode, {
      classTime: lastEnrollment?.start_time ?? null,
      baselineWeekly,
      recentWeekly,
      oldestDueDate: oldestDue,
      tenureDays: daysSinceJoin,
      assessmentDays,
      dropPct: drop,
      hasRisk,
    });
    if (!top) {
      reasons.push({
        code: "recency",
        label: REASON_META.recency.label,
        detail: "Frequência em dia",
        points: 0,
      });
    }
  }

  const breakdown: ScoreBreakdownItem[] = [
    { code: "recency", label: REASON_META.recency.label, points: roundPoints(recencyPoints), max: weights.recency },
    {
      code: "frequency_drop",
      label: REASON_META.frequency_drop.label,
      points: roundPoints(dropPoints),
      max: weights.frequencyDrop,
    },
    { code: "payment", label: REASON_META.payment.label, points: roundPoints(paymentPoints), max: weights.payment },
    { code: "tenure", label: REASON_META.tenure.label, points: roundPoints(tenurePoints), max: weights.tenure },
    {
      code: "schedule_change",
      label: REASON_META.schedule_change.label,
      points: roundPoints(schedulePoints),
      max: weights.scheduleChange,
    },
    {
      code: "assessment",
      label: REASON_META.assessment.label,
      points: roundPoints(assessmentPoints),
      max: weights.assessment,
    },
  ];

  if (comboApplied) {
    breakdown.push({
      code: "combo",
      label: REASON_META.combo.label,
      points: Math.max(1, score - Math.round(rawSum)),
      max: Math.round(rawSum * (settings.comboMultiplier - 1)),
    });
  }

  return {
    score,
    band,
    reasons,
    script,
    topCode,
    breakdown,
    valueAtRiskCents: valueAtRiskFor(band, student.plan_value_cents),
  };
}

export function parseStoredScore(json: string): StoredScorePayload {
  const parsed = JSON.parse(json) as Partial<StoredScorePayload>;
  return {
    reasons: parsed.reasons ?? [],
    script: parsed.script ?? "",
    topCode: parsed.topCode ?? "recency",
    breakdown: parsed.breakdown ?? [],
  };
}

export interface RecomputeResult {
  count: number;
  high: number;
  mid: number;
  low: number;
}

/**
 * Recalcula todos os alunos ativos da organização e substitui o snapshot do dia.
 */
export function recomputeAll(orgId: string, reference: string = todayISO()): RecomputeResult {
  const db = getDb();
  const settings = loadSettings(orgId);
  const students = db
    .prepare("SELECT id, plan_value_cents FROM students WHERE org_id = ? AND status = 'active'")
    .all(orgId) as unknown as { id: string; plan_value_cents: number }[];

  const result: RecomputeResult = { count: 0, high: 0, mid: 0, low: 0 };
  const createdAt = nowISO();

  inTransaction(() => {
    // Upsert mantém o mesmo id do snapshot do dia, preservando o vínculo das ações.
    const insert = db.prepare(
      `INSERT INTO risk_scores
         (id, org_id, student_id, snapshot_date, score, band, reasons_json, value_at_risk_cents, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         score = excluded.score,
         band = excluded.band,
         reasons_json = excluded.reasons_json,
         value_at_risk_cents = excluded.value_at_risk_cents,
         created_at = excluded.created_at`,
    );

    for (const student of students) {
      const computed = computeStudentScore(orgId, student.id, settings, reference);
      if (!computed) continue;

      const payload: StoredScorePayload = {
        reasons: computed.reasons,
        script: computed.script,
        topCode: computed.topCode,
        breakdown: computed.breakdown,
      };

      insert.run(
        `risk_${student.id}_${reference}`,
        orgId,
        student.id,
        reference,
        computed.score,
        computed.band,
        JSON.stringify(payload),
        computed.valueAtRiskCents,
        createdAt,
      );

      result.count += 1;
      result[computed.band] += 1;
    }

    db.prepare(
      `DELETE FROM risk_scores
        WHERE org_id = ? AND snapshot_date = ?
          AND student_id NOT IN (SELECT id FROM students WHERE org_id = ? AND status = 'active')`,
    ).run(orgId, reference, orgId);
  });

  return result;
}

/** Execução direta: `npx tsx server/src/services/scoring.ts <orgId>`. */
const invokedDirectly = process.argv[1]?.replace(/\\/g, "/").endsWith("services/scoring.ts");
if (invokedDirectly) {
  const orgId = process.argv[2];
  if (!orgId) {
    console.error("Uso: npx tsx server/src/services/scoring.ts <orgId>");
    process.exitCode = 1;
  } else {
    const started = Date.now();
    const result = recomputeAll(orgId);
    console.log(
      `Scores recalculados para ${orgId}: ${result.count} alunos (high ${result.high}, mid ${result.mid}, low ${result.low}) em ${Date.now() - started} ms`,
    );
  }
}
