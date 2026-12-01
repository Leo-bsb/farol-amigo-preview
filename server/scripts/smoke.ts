/**
 * Smoke test de ponta a ponta da API — Farol Amigo (QA / Nina).
 *
 * Exercita todos os endpoints de `docs/API.md`, valida o shape mínimo contra
 * `shared/contracts.ts`, isolamento entre organizações e os erros previstos.
 *
 * Uso:
 *   npm run qa                                   # http://localhost:3334
 *   BASE_URL=http://localhost:3333 npm run qa    # servidor da UI
 *   PORT=3350 npm run qa                         # atalho para localhost:3350
 *
 * Sai com código 1 se qualquer verificação falhar.
 */

import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type {
  ActionRecord,
  ClassRisk,
  ChurnPoint,
  DashboardResponse,
  EmailLogEntry,
  EmailPreviewResponse,
  EmailSettingsResponse,
  ImportCommitResponse,
  ImportPreviewResponse,
  MapResponse,
  OrgSummary,
  OutreachPlan,
  OutreachPlanResponse,
  ProblemCenterResponse,
  QueueItem,
  RecoveryResponse,
  RiskReason,
  SendEmailResponse,
  SessionResponse,
  SettingsResponse,
  StudentDetail,
} from "../../shared/contracts.js";

const here = dirname(fileURLToPath(import.meta.url));
let base = (process.env.BASE_URL ?? "").replace(/\/+$/, "");

/**
 * Sem BASE_URL explícito, prefere 3334 (porta sugerida para o smoke) e cai
 * para 3333 (servidor de produção/UI) quando só ele está no ar. Assim
 * `npm run qa` funciona tanto isolado quanto ao lado do `npm start`.
 */
async function resolveBase(): Promise<string> {
  if (base) return base;
  const candidates = [`http://localhost:${process.env.PORT ?? 3334}`];
  if (!process.env.PORT) candidates.push("http://localhost:3333");
  for (const candidate of candidates) {
    try {
      const response = await fetch(`${candidate}/api/health`);
      if (response.ok) return candidate;
    } catch {
      // porta fechada: tenta a próxima
    }
  }
  throw new Error(
    `Nenhum servidor respondeu em ${candidates.join(" ou ")}. Suba a API com \`npm start\` ou defina BASE_URL.`,
  );
}

/* ------------------------------------------------------------------ */
/* Infra de resultado                                                  */
/* ------------------------------------------------------------------ */

interface Result {
  name: string;
  ok: boolean;
  detail: string;
}

const results: Result[] = [];

async function check(name: string, run: () => Promise<string> | string): Promise<boolean> {
  try {
    const detail = await run();
    results.push({ name, ok: true, detail });
    return true;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    results.push({ name, ok: false, detail });
    return false;
  }
}

function fail(message: string): never {
  throw new Error(message);
}

function expect(condition: unknown, message: string): asserts condition {
  if (!condition) fail(message);
}

/* ------------------------------------------------------------------ */
/* Validadores de shape                                                */
/* ------------------------------------------------------------------ */

type Bag = Record<string, unknown>;

function record(value: unknown, path: string): Bag {
  expect(value !== null && typeof value === "object" && !Array.isArray(value), `${path}: objeto esperado`);
  return value as Bag;
}

function str(bag: Bag, key: string, path: string): string {
  const value = bag[key];
  expect(typeof value === "string", `${path}.${key}: string esperado (recebido ${typeof value})`);
  return value;
}

function num(bag: Bag, key: string, path: string): number {
  const value = bag[key];
  expect(typeof value === "number" && Number.isFinite(value), `${path}.${key}: number finito esperado`);
  return value;
}

function bool(bag: Bag, key: string, path: string): boolean {
  const value = bag[key];
  expect(typeof value === "boolean", `${path}.${key}: boolean esperado`);
  return value;
}

function nullableStr(bag: Bag, key: string, path: string): string | null {
  const value = bag[key];
  expect(value === null || typeof value === "string", `${path}.${key}: string|null esperado`);
  return value as string | null;
}

function nullableNum(bag: Bag, key: string, path: string): number | null {
  const value = bag[key];
  expect(
    value === null || (typeof value === "number" && Number.isFinite(value)),
    `${path}.${key}: number|null esperado`,
  );
  return value as number | null;
}

function arr(bag: Bag, key: string, path: string): unknown[] {
  const value = bag[key];
  expect(Array.isArray(value), `${path}.${key}: array esperado`);
  return value as unknown[];
}

function oneOf<T extends string>(bag: Bag, key: string, path: string, allowed: readonly T[]): T {
  const value = str(bag, key, path);
  expect(allowed.includes(value as T), `${path}.${key}: "${value}" fora de ${allowed.join("|")}`);
  return value as T;
}

const RISK_BANDS = ["high", "mid", "low"] as const;
const NICHE_IDS = ["academia", "escola"] as const;
const ACTION_KINDS = ["call", "email", "visit", "whatsapp"] as const;
const ACTION_OUTCOMES = ["pending", "reached", "returned", "refused", "no_answer"] as const;
const PAYMENT_STATUSES = ["paid", "late", "open"] as const;
const OUTREACH_CHANNELS = ["whatsapp", "ligacao", "presencial"] as const;
const OUTREACH_TONES = ["urgent", "warm", "practical", "direct"] as const;
const PROBLEM_TYPES = [
  "churn",
  "payment",
  "training",
  "compound",
  "occupancy",
  "equipment",
  "contracts",
  "team",
] as const;
const PROBLEM_DOMAINS = [
  "retention",
  "occupancy",
  "training",
  "team",
  "equipment",
  "receivables",
  "contracts",
  "reputation",
] as const;
const PROBLEM_SUBJECTS = [
  "student",
  "class",
  "unit",
  "asset",
  "contract",
  "employee",
] as const;
const PROBLEM_CONFIDENCES = ["low", "medium", "high"] as const;
const PROBLEM_STATUSES = [
  "open",
  "monitoring",
  "in_progress",
  "resolved",
  "dismissed",
] as const;
const PROBLEM_ACTIONS = [
  "contact",
  "payment",
  "training",
  "review",
  "maintenance",
  "schedule",
  "renegotiate",
  "assign",
  "inspect",
] as const;

function validateOrg(value: unknown, path: string): OrgSummary {
  const bag = record(value, path);
  str(bag, "id", path);
  str(bag, "name", path);
  str(bag, "segmentLabel", path);
  oneOf(bag, "segment", path, ["academia", "escola"] as const);
  str(bag, "city", path);
  oneOf(bag, "plan", path, ["Essencial", "Rede", "Demonstração"] as const);
  num(bag, "monthlyFeeCents", path);
  num(bag, "units", path);
  num(bag, "students", path);
  str(bag, "tagline", path);
  return bag as unknown as OrgSummary;
}

function validateReason(value: unknown, path: string): RiskReason {
  const bag = record(value, path);
  str(bag, "code", path);
  str(bag, "label", path);
  str(bag, "detail", path);
  num(bag, "points", path);
  return bag as unknown as RiskReason;
}

function validateOutreach(value: unknown, path: string): OutreachPlan {
  const bag = record(value, path);
  oneOf(bag, "channel", path, OUTREACH_CHANNELS);
  str(bag, "strategy", path);
  str(bag, "angle", path);
  str(bag, "offer", path);
  str(bag, "nextStep", path);
  str(bag, "bestTime", path);
  str(bag, "whatsappMessage", path);
  str(bag, "callScript", path);
  oneOf(bag, "tone", path, OUTREACH_TONES);

  const objections = arr(bag, "objections", path);
  expect(objections.length >= 3, `${path}.objections: ${objections.length} (mínimo 3)`);
  objections.forEach((item, index) => {
    const objection = record(item, `${path}.objections[${index}]`);
    str(objection, "objection", `${path}.objections[${index}]`);
    str(objection, "response", `${path}.objections[${index}]`);
  });

  const followUp = arr(bag, "followUp", path);
  expect(followUp.length >= 3, `${path}.followUp: ${followUp.length} (mínimo 3)`);
  followUp.forEach((step, index) => {
    expect(
      typeof step === "string" && step.length > 0,
      `${path}.followUp[${index}]: string esperada`,
    );
  });

  const url = bag.whatsappUrl;
  expect(url === null || typeof url === "string", `${path}.whatsappUrl: string|null esperado`);
  if (typeof url === "string") {
    expect(url.startsWith("https://wa.me/"), `${path}.whatsappUrl: link wa.me esperado`);
    expect(url.includes("?text="), `${path}.whatsappUrl: mensagem codificada ausente`);
  }

  return bag as unknown as OutreachPlan;
}

function validateProblemCenter(value: unknown): ProblemCenterResponse {
  const bag = record(value, "problems");
  validateOrg(bag.org, "problems.org");
  num(bag, "horizonDays", "problems");
  str(bag, "generatedAt", "problems");
  str(bag, "headline", "problems");

  const summary = record(bag.summary, "problems.summary");
  num(summary, "total", "problems.summary");
  num(summary, "open", "problems.summary");
  num(summary, "impactCents", "problems.summary");
  arr(summary, "byType", "problems.summary").forEach((item, index) => {
    const row = record(item, `problems.summary.byType[${index}]`);
    oneOf(row, "type", `problems.summary.byType[${index}]`, PROBLEM_TYPES);
    str(row, "label", `problems.summary.byType[${index}]`);
    num(row, "count", `problems.summary.byType[${index}]`);
    num(row, "impactCents", `problems.summary.byType[${index}]`);
  });
  arr(summary, "byDomain", "problems.summary").forEach((item, index) => {
    const row = record(item, `problems.summary.byDomain[${index}]`);
    oneOf(row, "domain", `problems.summary.byDomain[${index}]`, PROBLEM_DOMAINS);
    str(row, "label", `problems.summary.byDomain[${index}]`);
    num(row, "count", `problems.summary.byDomain[${index}]`);
    num(row, "impactCents", `problems.summary.byDomain[${index}]`);
  });

  const modules = arr(bag, "modules", "problems");
  expect(modules.length > 0, "problems.modules: vazio");
  modules.forEach((item, index) => {
    const path = `problems.modules[${index}]`;
    const row = record(item, path);
    oneOf(row, "id", path, PROBLEM_DOMAINS);
    str(row, "name", path);
    str(row, "description", path);
    bool(row, "enabled", path);
    str(row, "planLabel", path);
    nullableStr(row, "lockedReason", path);
  });

  const problems = arr(bag, "problems", "problems");
  problems.forEach((item, index) => {
    const path = `problems.problems[${index}]`;
    const problem = record(item, path);
    str(problem, "id", path);
    oneOf(problem, "domain", path, PROBLEM_DOMAINS);
    str(problem, "code", path);
    oneOf(problem, "type", path, PROBLEM_TYPES);
    str(problem, "typeLabel", path);
    str(problem, "title", path);
    str(problem, "summary", path);
    oneOf(problem, "confidence", path, PROBLEM_CONFIDENCES);
    oneOf(problem, "status", path, PROBLEM_STATUSES);
    num(problem, "impactCents", path);
    nullableStr(problem, "studentId", path);
    nullableStr(problem, "owner", path);
    nullableStr(problem, "dueAt", path);

    const subject = record(problem.subject, `${path}.subject`);
    oneOf(subject, "kind", `${path}.subject`, PROBLEM_SUBJECTS);
    str(subject, "id", `${path}.subject`);
    str(subject, "label", `${path}.subject`);
    if (subject.href !== undefined) str(subject, "href", `${path}.subject`);

    const window = record(problem.predictedWindow, `${path}.predictedWindow`);
    str(window, "label", `${path}.predictedWindow`);
    str(window, "start", `${path}.predictedWindow`);
    str(window, "end", `${path}.predictedWindow`);
    num(window, "days", `${path}.predictedWindow`);

    arr(problem, "signals", path).forEach((signal, signalIndex) => {
      expect(
        typeof signal === "string" && signal.length > 0,
        `${path}.signals[${signalIndex}]: string não vazia esperada`,
      );
    });

    const breakdown = arr(problem, "impactBreakdown", path);
    if (problem.impactCents !== 0) {
      expect(breakdown.length > 0, `${path}.impactBreakdown: vazio com impacto > 0`);
    }
    breakdown.forEach((entry, breakdownIndex) => {
      const row = record(entry, `${path}.impactBreakdown[${breakdownIndex}]`);
      str(row, "label", `${path}.impactBreakdown[${breakdownIndex}]`);
      num(row, "cents", `${path}.impactBreakdown[${breakdownIndex}]`);
      str(row, "method", `${path}.impactBreakdown[${breakdownIndex}]`);
    });

    const evidence = arr(problem, "evidence", path);
    expect(evidence.length > 0, `${path}.evidence: vazio`);
    evidence.forEach((entry, evidenceIndex) => {
      const row = record(entry, `${path}.evidence[${evidenceIndex}]`);
      str(row, "code", `${path}.evidence[${evidenceIndex}]`);
      str(row, "label", `${path}.evidence[${evidenceIndex}]`);
      str(row, "detail", `${path}.evidence[${evidenceIndex}]`);
      if (row.points !== undefined) num(row, "points", `${path}.evidence[${evidenceIndex}]`);
      if (row.source !== undefined) str(row, "source", `${path}.evidence[${evidenceIndex}]`);
    });

    const actions = arr(problem, "actions", path);
    expect(actions.length > 0, `${path}.actions: vazio`);
    actions.forEach((entry, actionIndex) => {
      const row = record(entry, `${path}.actions[${actionIndex}]`);
      str(row, "title", `${path}.actions[${actionIndex}]`);
      str(row, "owner", `${path}.actions[${actionIndex}]`);
      str(row, "dueAt", `${path}.actions[${actionIndex}]`);
      oneOf(row, "kind", `${path}.actions[${actionIndex}]`, PROBLEM_ACTIONS);
    });

    if (problem.student !== null) validateQueueItem(problem.student, `${path}.student`);
  });

  return bag as unknown as ProblemCenterResponse;
}

function validateAction(value: unknown, path: string): ActionRecord {
  const bag = record(value, path);
  str(bag, "id", path);
  str(bag, "studentId", path);
  str(bag, "studentName", path);
  oneOf(bag, "kind", path, ACTION_KINDS);
  oneOf(bag, "outcome", path, ACTION_OUTCOMES);
  nullableStr(bag, "note", path);
  str(bag, "createdBy", path);
  str(bag, "createdAt", path);
  return bag as unknown as ActionRecord;
}

function validateQueueItem(value: unknown, path: string): QueueItem {
  const bag = record(value, path);
  str(bag, "id", path);
  str(bag, "name", path);
  str(bag, "initials", path);
  oneOf(bag, "niche", path, NICHE_IDS);
  str(bag, "unitId", path);
  str(bag, "unitName", path);
  str(bag, "planName", path);
  num(bag, "planValueCents", path);
  str(bag, "phone", path);
  nullableStr(bag, "className", path);
  nullableStr(bag, "classSchedule", path);
  nullableStr(bag, "instructor", path);
  str(bag, "joinedAt", path);
  num(bag, "tenureDays", path);
  nullableStr(bag, "lastVisitAt", path);
  nullableNum(bag, "daysSinceLastVisit", path);
  num(bag, "attendance30d", path);
  const score = num(bag, "riskScore", path);
  expect(score >= 0 && score <= 100, `${path}.riskScore: ${score} fora de 0..100`);
  oneOf(bag, "riskBand", path, RISK_BANDS);
  num(bag, "valueAtRiskCents", path);
  validateReason(bag.topReason, `${path}.topReason`);
  const reasons = arr(bag, "reasons", path);
  expect(reasons.length > 0, `${path}.reasons: pelo menos um motivo esperado`);
  reasons.forEach((reason, index) => validateReason(reason, `${path}.reasons[${index}]`));
  str(bag, "script", path);
  validateOutreach(bag.outreach, `${path}.outreach`);
  expect(
    bag.lastAction === null || (typeof bag.lastAction === "object" && !Array.isArray(bag.lastAction)),
    `${path}.lastAction: null ou ActionRecord esperado`,
  );
  if (bag.lastAction !== null) validateAction(bag.lastAction, `${path}.lastAction`);
  return bag as unknown as QueueItem;
}

function validateChurnPoint(value: unknown, path: string): ChurnPoint {
  const bag = record(value, path);
  str(bag, "month", path);
  str(bag, "label", path);
  num(bag, "churnPct", path);
  num(bag, "lost", path);
  return bag as unknown as ChurnPoint;
}

function validateClassRisk(value: unknown, path: string): ClassRisk {
  const bag = record(value, path);
  str(bag, "id", path);
  str(bag, "name", path);
  str(bag, "modality", path);
  str(bag, "weekdayLabel", path);
  str(bag, "startTime", path);
  str(bag, "instructor", path);
  num(bag, "enrolled", path);
  num(bag, "capacity", path);
  num(bag, "occupancyPct", path);
  num(bag, "highRisk", path);
  num(bag, "churnPct", path);
  return bag as unknown as ClassRisk;
}

function validateDashboard(value: unknown): DashboardResponse {
  const bag = record(value, "dashboard");
  validateOrg(bag.org, "dashboard.org");
  str(bag, "snapshotDate", "dashboard");

  const stats = record(bag.stats, "dashboard.stats");
  for (const key of [
    "activeStudents",
    "highRisk",
    "midRisk",
    "valueAtRiskCents",
    "recovered30d",
    "recoveredValue30dCents",
    "churnPct",
    "churnPrevPct",
    "benchmarkChurnPct",
    "actionsThisWeek",
    "actionsTarget",
  ]) {
    num(stats, key, "dashboard.stats");
  }

  const queue = arr(bag, "queue", "dashboard");
  expect(queue.length > 0, "dashboard.queue: fila vazia no seed");
  expect(queue.length <= 8, `dashboard.queue: ${queue.length} itens (máximo 8)`);
  queue.forEach((item, index) => {
    const parsed = validateQueueItem(item, `dashboard.queue[${index}]`);
    expect(parsed.riskBand !== "low", `dashboard.queue[${index}]: fila não deve trazer risco baixo`);
  });

  const series = arr(bag, "churnSeries", "dashboard");
  expect(series.length > 0, "dashboard.churnSeries: série vazia");
  series.forEach((point, index) => validateChurnPoint(point, `dashboard.churnSeries[${index}]`));

  const classes = arr(bag, "topClasses", "dashboard");
  classes.forEach((item, index) => validateClassRisk(item, `dashboard.topClasses[${index}]`));

  if (bag.lastImport !== null) {
    const lastImport = record(bag.lastImport, "dashboard.lastImport");
    str(lastImport, "fileName", "dashboard.lastImport");
    num(lastImport, "rows", "dashboard.lastImport");
    str(lastImport, "createdAt", "dashboard.lastImport");
  }

  return bag as unknown as DashboardResponse;
}

function validateOutreachPlan(value: unknown): OutreachPlanResponse {
  const bag = record(value, "outreach");
  validateOrg(bag.org, "outreach.org");
  str(bag, "snapshotDate", "outreach");

  const campaign = record(bag.campaign, "outreach.campaign");
  num(campaign, "totalStudents", "outreach.campaign");
  num(campaign, "totalValueAtRiskCents", "outreach.campaign");
  str(campaign, "headline", "outreach.campaign");

  const byReason = arr(campaign, "byReason", "outreach.campaign");
  expect(byReason.length > 0, "outreach.campaign.byReason: vazio no seed");
  byReason.forEach((item, index) => {
    const reason = record(item, `outreach.campaign.byReason[${index}]`);
    str(reason, "code", `outreach.campaign.byReason[${index}]`);
    str(reason, "label", `outreach.campaign.byReason[${index}]`);
    num(reason, "students", `outreach.campaign.byReason[${index}]`);
    num(reason, "valueAtRiskCents", `outreach.campaign.byReason[${index}]`);
  });

  const steps = arr(campaign, "steps", "outreach.campaign");
  expect(steps.length === 5, `outreach.campaign.steps: ${steps.length} (esperado 5)`);
  steps.forEach((item, index) => {
    const step = record(item, `outreach.campaign.steps[${index}]`);
    str(step, "day", `outreach.campaign.steps[${index}]`);
    str(step, "title", `outreach.campaign.steps[${index}]`);
    str(step, "detail", `outreach.campaign.steps[${index}]`);
  });

  const items = arr(bag, "items", "outreach");
  expect(items.length > 0, "outreach.items: vazio no seed");
  items.forEach((item, index) => validateQueueItem(item, `outreach.items[${index}]`));

  return bag as unknown as OutreachPlanResponse;
}

function validateStudentDetail(value: unknown): StudentDetail {
  const detail = validateQueueItem(value, "student");
  const bag = value as Bag;
  str(bag, "email", "student");
  str(bag, "phone", "student");
  oneOf(bag, "status", "student", ["active", "cancelled"] as const);
  nullableStr(bag, "cancelledAt", "student");
  nullableStr(bag, "cancelReason", "student");

  arr(bag, "classes", "student").forEach((item, index) => {
    const klass = record(item, `student.classes[${index}]`);
    str(klass, "id", `student.classes[${index}]`);
    str(klass, "name", `student.classes[${index}]`);
    str(klass, "modality", `student.classes[${index}]`);
    num(klass, "weekday", `student.classes[${index}]`);
    str(klass, "weekdayLabel", `student.classes[${index}]`);
    str(klass, "startTime", `student.classes[${index}]`);
    str(klass, "instructor", `student.classes[${index}]`);
    num(klass, "capacity", `student.classes[${index}]`);
    num(klass, "enrolled", `student.classes[${index}]`);
  });

  arr(bag, "payments", "student").forEach((item, index) => {
    const payment = record(item, `student.payments[${index}]`);
    str(payment, "id", `student.payments[${index}]`);
    str(payment, "dueDate", `student.payments[${index}]`);
    nullableStr(payment, "paidAt", `student.payments[${index}]`);
    num(payment, "amountCents", `student.payments[${index}]`);
    oneOf(payment, "status", `student.payments[${index}]`, PAYMENT_STATUSES);
  });

  arr(bag, "attendance", "student").forEach((item, index) => {
    const attendance = record(item, `student.attendance[${index}]`);
    str(attendance, "date", `student.attendance[${index}]`);
    bool(attendance, "present", `student.attendance[${index}]`);
    str(attendance, "className", `student.attendance[${index}]`);
  });

  arr(bag, "assessments", "student").forEach((item, index) => {
    const assessment = record(item, `student.assessments[${index}]`);
    str(assessment, "id", `student.assessments[${index}]`);
    str(assessment, "date", `student.assessments[${index}]`);
    str(assessment, "type", `student.assessments[${index}]`);
  });

  const timeline = arr(bag, "timeline", "student");
  expect(timeline.length > 0, "student.timeline: vazia");
  timeline.forEach((item, index) => {
    const event = record(item, `student.timeline[${index}]`);
    str(event, "id", `student.timeline[${index}]`);
    oneOf(event, "type", `student.timeline[${index}]`, [
      "visit",
      "payment",
      "assessment",
      "schedule",
      "action",
      "enrollment",
      "churn",
    ] as const);
    str(event, "date", `student.timeline[${index}]`);
    str(event, "title", `student.timeline[${index}]`);
    str(event, "detail", `student.timeline[${index}]`);
    oneOf(event, "tone", `student.timeline[${index}]`, [
      "neutral",
      "positive",
      "warning",
      "danger",
    ] as const);
  });

  arr(bag, "actions", "student").forEach((item, index) =>
    validateAction(item, `student.actions[${index}]`),
  );

  const breakdown = arr(bag, "scoreBreakdown", "student");
  expect(breakdown.length > 0, "student.scoreBreakdown: vazio");
  breakdown.forEach((item, index) => {
    const row = record(item, `student.scoreBreakdown[${index}]`);
    str(row, "code", `student.scoreBreakdown[${index}]`);
    str(row, "label", `student.scoreBreakdown[${index}]`);
    num(row, "points", `student.scoreBreakdown[${index}]`);
    num(row, "max", `student.scoreBreakdown[${index}]`);
  });

  const series = arr(bag, "attendanceSeries", "student");
  expect(series.length === 12, `student.attendanceSeries: ${series.length} semanas (esperado 12)`);
  series.forEach((item, index) => {
    const week = record(item, `student.attendanceSeries[${index}]`);
    str(week, "weekLabel", `student.attendanceSeries[${index}]`);
    num(week, "visits", `student.attendanceSeries[${index}]`);
    num(week, "baseline", `student.attendanceSeries[${index}]`);
  });

  return detail as StudentDetail;
}

function validateMap(value: unknown): MapResponse {
  const bag = record(value, "map");
  validateOrg(bag.org, "map.org");
  str(bag, "snapshotDate", "map");

  arr(bag, "churnSeries", "map").forEach((item, index) =>
    validateChurnPoint(item, `map.churnSeries[${index}]`),
  );

  const byModality = arr(bag, "byModality", "map");
  expect(byModality.length > 0, "map.byModality: vazio");
  byModality.forEach((item, index) => {
    const row = record(item, `map.byModality[${index}]`);
    str(row, "label", `map.byModality[${index}]`);
    num(row, "students", `map.byModality[${index}]`);
    num(row, "churnPct", `map.byModality[${index}]`);
  });

  const byTenure = arr(bag, "byTenure", "map");
  expect(byTenure.length > 0, "map.byTenure: vazio");
  byTenure.forEach((item, index) => {
    const row = record(item, `map.byTenure[${index}]`);
    str(row, "label", `map.byTenure[${index}]`);
    num(row, "students", `map.byTenure[${index}]`);
    num(row, "churnPct", `map.byTenure[${index}]`);
  });

  const bySlot = arr(bag, "bySlot", "map");
  expect(bySlot.length > 0, "map.bySlot: vazio");
  bySlot.forEach((item, index) => {
    const slot = record(item, `map.bySlot[${index}]`);
    str(slot, "label", `map.bySlot[${index}]`);
    num(slot, "weekday", `map.bySlot[${index}]`);
    num(slot, "hour", `map.bySlot[${index}]`);
    num(slot, "capacity", `map.bySlot[${index}]`);
    num(slot, "enrolled", `map.bySlot[${index}]`);
    num(slot, "occupancyPct", `map.bySlot[${index}]`);
    num(slot, "highRisk", `map.bySlot[${index}]`);
  });

  const classes = arr(bag, "classes", "map");
  expect(classes.length > 0, "map.classes: vazio");
  classes.forEach((item, index) => validateClassRisk(item, `map.classes[${index}]`));

  const totals = record(bag.totals, "map.totals");
  num(totals, "churnPct", "map.totals");
  num(totals, "benchmarkChurnPct", "map.totals");
  num(totals, "avgOccupancyPct", "map.totals");
  num(totals, "emptySeats", "map.totals");

  return bag as unknown as MapResponse;
}

function validateRecovery(value: unknown): RecoveryResponse {
  const bag = record(value, "recovery");
  validateOrg(bag.org, "recovery.org");
  num(bag, "periodDays", "recovery");
  for (const key of [
    "contacted",
    "returned",
    "refused",
    "noAnswer",
    "pending",
    "recoveredValueCents",
    "conversionPct",
    "planMonthlyFeeCents",
    "planCostCents",
    "paybackMultiple",
    "netValueCents",
  ]) {
    num(bag, key, "recovery");
  }

  arr(bag, "series", "recovery").forEach((item, index) => {
    const week = record(item, `recovery.series[${index}]`);
    str(week, "label", `recovery.series[${index}]`);
    num(week, "contacted", `recovery.series[${index}]`);
    num(week, "returned", `recovery.series[${index}]`);
  });

  arr(bag, "byReason", "recovery").forEach((item, index) => {
    const row = record(item, `recovery.byReason[${index}]`);
    str(row, "label", `recovery.byReason[${index}]`);
    num(row, "contacted", `recovery.byReason[${index}]`);
    num(row, "returned", `recovery.byReason[${index}]`);
    num(row, "conversionPct", `recovery.byReason[${index}]`);
  });

  arr(bag, "byKind", "recovery").forEach((item, index) => {
    const row = record(item, `recovery.byKind[${index}]`);
    oneOf(row, "kind", `recovery.byKind[${index}]`, ACTION_KINDS);
    str(row, "label", `recovery.byKind[${index}]`);
    num(row, "contacted", `recovery.byKind[${index}]`);
    num(row, "returned", `recovery.byKind[${index}]`);
    num(row, "conversionPct", `recovery.byKind[${index}]`);
  });

  arr(bag, "recent", "recovery").forEach((item, index) =>
    validateAction(item, `recovery.recent[${index}]`),
  );

  return bag as unknown as RecoveryResponse;
}

const WEIGHT_KEYS = [
  "recency",
  "frequencyDrop",
  "payment",
  "tenure",
  "scheduleChange",
  "assessment",
] as const;

function validateSettings(value: unknown): SettingsResponse {
  const bag = record(value, "settings");
  validateOrg(bag.org, "settings.org");

  const units = arr(bag, "units", "settings");
  expect(units.length > 0, "settings.units: vazio");
  units.forEach((item, index) => {
    const unit = record(item, `settings.units[${index}]`);
    str(unit, "id", `settings.units[${index}]`);
    str(unit, "name", `settings.units[${index}]`);
    str(unit, "address", `settings.units[${index}]`);
    num(unit, "students", `settings.units[${index}]`);
  });

  const weights = record(bag.weights, "settings.weights");
  let total = 0;
  for (const key of WEIGHT_KEYS) total += num(weights, key, "settings.weights");
  expect(total === 100, `settings.weights: soma ${total} (esperado 100)`);

  const combo = num(bag, "comboMultiplier", "settings");
  expect(combo >= 1 && combo <= 1.5, `settings.comboMultiplier: ${combo} fora de 1..1.5`);

  const thresholds = record(bag.thresholds, "settings.thresholds");
  const high = num(thresholds, "high", "settings.thresholds");
  const mid = num(thresholds, "mid", "settings.thresholds");
  expect(high > mid, `settings.thresholds: high ${high} <= mid ${mid}`);

  num(bag, "weightsTotal", "settings");
  nullableStr(bag, "lastSyncAt", "settings");

  arr(bag, "importHistory", "settings").forEach((item, index) => {
    const entry = record(item, `settings.importHistory[${index}]`);
    str(entry, "id", `settings.importHistory[${index}]`);
    str(entry, "fileName", `settings.importHistory[${index}]`);
    num(entry, "rows", `settings.importHistory[${index}]`);
    num(entry, "inserted", `settings.importHistory[${index}]`);
    num(entry, "updated", `settings.importHistory[${index}]`);
    num(entry, "skipped", `settings.importHistory[${index}]`);
    str(entry, "createdAt", `settings.importHistory[${index}]`);
  });

  return bag as unknown as SettingsResponse;
}

function validatePreview(value: unknown): ImportPreviewResponse {
  const bag = record(value, "importPreview");
  str(bag, "fileName", "importPreview");
  const columns = arr(bag, "detectedColumns", "importPreview");
  expect(columns.length > 0, "importPreview.detectedColumns: vazio");
  columns.forEach((column, index) =>
    expect(typeof column === "string", `importPreview.detectedColumns[${index}]: string esperado`),
  );

  const mapping = record(bag.mapping, "importPreview.mapping");
  for (const key of [
    "name",
    "email",
    "phone",
    "planName",
    "planValue",
    "joinedAt",
    "lastVisitAt",
  ]) {
    nullableStr(mapping, key, "importPreview.mapping");
  }

  const totalRows = num(bag, "totalRows", "importPreview");
  expect(totalRows > 0, "importPreview.totalRows: zero");
  const sample = arr(bag, "sample", "importPreview");
  expect(sample.length > 0, "importPreview.sample: vazio");
  sample.forEach((item, index) => {
    const row = record(item, `importPreview.sample[${index}]`);
    for (const value of Object.values(row)) {
      expect(
        typeof value === "string",
        `importPreview.sample[${index}]: valores string esperados`,
      );
    }
  });

  arr(bag, "warnings", "importPreview").forEach((warning, index) =>
    expect(typeof warning === "string", `importPreview.warnings[${index}]: string esperado`),
  );
  bool(bag, "canCommit", "importPreview");
  return bag as unknown as ImportPreviewResponse;
}

function validateCommit(value: unknown): ImportCommitResponse {
  const bag = record(value, "importCommit");
  str(bag, "logId", "importCommit");
  str(bag, "fileName", "importCommit");
  num(bag, "rows", "importCommit");
  num(bag, "inserted", "importCommit");
  num(bag, "updated", "importCommit");
  num(bag, "skipped", "importCommit");
  arr(bag, "warnings", "importCommit");
  return bag as unknown as ImportCommitResponse;
}

function validateEmailSettings(value: unknown): EmailSettingsResponse {
  const bag = record(value, "emailSettings");
  validateOrg(bag.org, "emailSettings.org");
  const settings = record(bag.settings, "emailSettings.settings");

  bool(settings, "enabled", "emailSettings.settings");
  const recipients = arr(settings, "recipients", "emailSettings.settings");
  expect(
    recipients.length >= 1 && recipients.length <= 10,
    `emailSettings.settings.recipients: ${recipients.length} (esperado 1..10)`,
  );
  recipients.forEach((recipient, index) => {
    expect(
      typeof recipient === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(recipient),
      `emailSettings.settings.recipients[${index}]: e-mail inválido (${String(recipient)})`,
    );
  });

  const weekday = num(settings, "weekday", "emailSettings.settings");
  expect(Number.isInteger(weekday) && weekday >= 0 && weekday <= 6, `emailSettings.weekday: ${weekday}`);
  const hour = num(settings, "hour", "emailSettings.settings");
  expect(Number.isInteger(hour) && hour >= 0 && hour <= 23, `emailSettings.hour: ${hour}`);
  str(settings, "timezone", "emailSettings.settings");
  nullableStr(settings, "lastSentAt", "emailSettings.settings");
  const nextSendAt = nullableStr(settings, "nextSendAt", "emailSettings.settings");
  if (nextSendAt !== null) {
    expect(!Number.isNaN(Date.parse(nextSendAt)), `emailSettings.nextSendAt inválido: ${nextSendAt}`);
  }
  oneOf(settings, "provider", "emailSettings.settings", ["resend", "preview"] as const);
  str(settings, "fromAddress", "emailSettings.settings");
  return bag as unknown as EmailSettingsResponse;
}

function validateEmailPreview(value: unknown): EmailPreviewResponse {
  const bag = record(value, "emailPreview");
  str(bag, "subject", "emailPreview");
  const html = str(bag, "html", "emailPreview");
  const text = str(bag, "text", "emailPreview");
  expect(html.includes("<html"), "emailPreview.html: documento HTML esperado");
  expect(text.length > 0, "emailPreview.text: vazio");
  num(bag, "recipientCount", "emailPreview");
  num(bag, "itemCount", "emailPreview");
  num(bag, "valueAtRiskCents", "emailPreview");
  return bag as unknown as EmailPreviewResponse;
}

function validateEmailLogEntry(value: unknown, path: string): EmailLogEntry {
  const bag = record(value, path);
  str(bag, "id", path);
  str(bag, "sentAt", path);
  oneOf(bag, "status", path, ["sent", "preview", "failed"] as const);
  oneOf(bag, "provider", path, ["resend", "preview"] as const);
  arr(bag, "recipients", path);
  str(bag, "subject", path);
  num(bag, "itemCount", path);
  nullableStr(bag, "error", path);
  return bag as unknown as EmailLogEntry;
}

function validateSendEmail(value: unknown): SendEmailResponse {
  const bag = record(value, "sendEmail");
  validateEmailLogEntry(bag.log, "sendEmail.log");
  bool(bag, "preview", "sendEmail");
  nullableStr(bag, "outboxFile", "sendEmail");
  return bag as unknown as SendEmailResponse;
}

function validateApiError(value: unknown, path: string): { error: string; message: string } {
  const bag = record(value, path);
  const code = str(bag, "error", path);
  const message = str(bag, "message", path);
  return { error: code, message };
}

/* ------------------------------------------------------------------ */
/* HTTP                                                                */
/* ------------------------------------------------------------------ */

interface ApiResponse {
  status: number;
  body: unknown;
  text: string;
}

async function api(
  path: string,
  options: { token?: string | null; method?: string; body?: unknown } = {},
): Promise<ApiResponse> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.body !== undefined) headers["Content-Type"] = "application/json";

  const response = await fetch(`${base}/api${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const text = await response.text();
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text) as unknown;
    } catch {
      body = text;
    }
  }
  return { status: response.status, body, text };
}

function expectStatus(response: ApiResponse, status: number, path: string): void {
  expect(
    response.status === status,
    `${path}: HTTP ${response.status} (esperado ${status}) — ${response.text.slice(0, 180)}`,
  );
}

/* ------------------------------------------------------------------ */
/* Roteiro                                                             */
/* ------------------------------------------------------------------ */

async function main(): Promise<void> {
  base = await resolveBase();
  console.log(`\nFarol Amigo — smoke test contra ${base}\n`);

  let acadToken = "";
  let idiomaToken = "";
  let acadOrg: OrgSummary | null = null;
  let idiomaOrg: OrgSummary | null = null;
  let detailId = "";
  let idiomaStudentId = "";

  await check("health", async () => {
    const response = await api("/health");
    expectStatus(response, 200, "/health");
    const bag = record(response.body, "health");
    expect(str(bag, "status", "health") === "ok", "health.status: esperado ok");
    const students = num(bag, "students", "health");
    expect(students >= 1300, `health.students: ${students} (esperado >= 1300)`);
    return `${students} alunos no banco`;
  });

  await check("auth/orgs", async () => {
    const response = await api("/auth/orgs");
    expectStatus(response, 200, "/auth/orgs");
    expect(Array.isArray(response.body), "auth/orgs: array esperado");
    const orgs = (response.body as unknown[]).map((org, index) =>
      validateOrg(org, `orgs[${index}]`),
    );
    expect(orgs.length >= 2, `auth/orgs: ${orgs.length} organizações (esperado 2)`);
    acadOrg = orgs.find((org) => org.id === "acad-movimento") ?? null;
    idiomaOrg = orgs.find((org) => org.id === "idiomas-horizonte") ?? null;
    expect(acadOrg, "auth/orgs: acad-movimento ausente");
    expect(idiomaOrg, "auth/orgs: idiomas-horizonte ausente");
    return `${orgs.length} orgs: ${orgs.map((org) => org.id).join(", ")}`;
  });

  await check("auth/demo academia", async () => {
    const response = await api("/auth/demo", {
      method: "POST",
      body: { orgId: "acad-movimento" },
    });
    expectStatus(response, 200, "/auth/demo");
    const bag = record(response.body, "session");
    const token = str(bag, "token", "session");
    expect(token === "demo:acad-movimento", `session.token: ${token}`);
    validateOrg(bag.org, "session.org");
    expect(bool(bag, "demo", "session"), "session.demo: esperado true");
    acadToken = token;
    return "token da Academia Movimento";
  });

  await check("auth/demo escola", async () => {
    const response = await api("/auth/demo", {
      method: "POST",
      body: { orgId: "idiomas-horizonte" },
    });
    expectStatus(response, 200, "/auth/demo");
    const session = response.body as SessionResponse;
    expect(session.token === "demo:idiomas-horizonte", `session.token: ${session.token}`);
    validateOrg(session.org, "session.org");
    idiomaToken = session.token;
    return "token de Idiomas Horizonte";
  });

  await check("401 sem token", async () => {
    const response = await api("/dashboard");
    expectStatus(response, 401, "/dashboard sem token");
    const error = validateApiError(response.body, "error");
    expect(error.error === "unauthorized", `error.error: ${error.error}`);
    return error.message;
  });

  await check("401 org desconhecida", async () => {
    const response = await api("/dashboard", { token: "demo:org-inexistente" });
    expectStatus(response, 401, "/dashboard org desconhecida");
    const error = validateApiError(response.body, "error");
    expect(error.error === "unauthorized", `error.error: ${error.error}`);
    return error.message;
  });

  await check("GET /dashboard + shape", async () => {
    const response = await api("/dashboard", { token: acadToken });
    expectStatus(response, 200, "/dashboard");
    const dashboard = validateDashboard(response.body);
    expect(
      dashboard.stats.activeStudents === acadOrg?.students,
      `dashboard.stats.activeStudents ${dashboard.stats.activeStudents} != org.students ${acadOrg?.students}`,
    );
    return `${dashboard.queue.length} na fila · high ${dashboard.stats.highRisk} · mid ${dashboard.stats.midRisk}`;
  });

  await check("GET /risk/queue?band=high&limit=5", async () => {
    const response = await api("/risk/queue?band=high&limit=5", { token: acadToken });
    expectStatus(response, 200, "/risk/queue");
    const bag = record(response.body, "queue");
    const items = arr(bag, "items", "queue");
    expect(items.length > 0 && items.length <= 5, `queue.items: ${items.length}`);
    items.forEach((item, index) => {
      const parsed = validateQueueItem(item, `queue.items[${index}]`);
      expect(parsed.riskBand === "high", `queue.items[${index}]: band ${parsed.riskBand}`);
      expect(parsed.script.length > 0, `queue.items[${index}]: script vazio`);
    });
    const total = num(bag, "total", "queue");
    expect(total >= items.length, `queue.total: ${total} < items`);
    return `${items.length} itens high · total ${total}`;
  });

  await check("GET /risk/queue?search=<nome>", async () => {
    const reference = await api("/risk/queue?limit=1", { token: acadToken });
    expectStatus(reference, 200, "/risk/queue?limit=1");
    const first = validateQueueItem(
      arr(record(reference.body, "queue"), "items", "queue")[0],
      "queue.items[0]",
    );
    const term = first.name.split(/\s+/)[0] ?? first.name;
    const response = await api(`/risk/queue?search=${encodeURIComponent(term)}&limit=50`, {
      token: acadToken,
    });
    expectStatus(response, 200, "/risk/queue?search");
    const items = arr(record(response.body, "queue"), "items", "queue");
    expect(items.length > 0, `queue search "${term}": nenhum resultado`);
    const found = items.some((item) => {
      const parsed = validateQueueItem(item, "queue.item");
      return parsed.id === first.id;
    });
    expect(found, `queue search "${term}": ${first.name} não retornou`);
    return `busca "${term}" encontrou ${items.length} item(ns)`;
  });

  await check("GET /outreach/plan + shape", async () => {
    const response = await api("/outreach/plan?limit=8", { token: acadToken });
    expectStatus(response, 200, "/outreach/plan");
    const plan = validateOutreachPlan(response.body);
    expect(plan.items.length <= 8, `outreach.items: ${plan.items.length} (limite 8)`);
    expect(
      plan.campaign.totalStudents >= plan.items.length,
      `outreach.campaign.totalStudents: ${plan.campaign.totalStudents} < items`,
    );

    for (const item of plan.items) {
      if (item.outreach.channel === "whatsapp") {
        expect(item.outreach.whatsappUrl !== null, `${item.name}: canal whatsapp sem link`);
      }
      const first = item.name.split(/\s+/)[0] ?? item.name;
      expect(
        item.outreach.whatsappMessage.includes(first),
        `${item.name}: mensagem sem o primeiro nome`,
      );
      expect(item.outreach.whatsappMessage.length <= 700, `${item.name}: mensagem longa demais`);
    }

    return `${plan.items.length} planos · ${plan.campaign.totalStudents} alunos mapeados · ${plan.campaign.byReason.length} motivos`;
  });

  await check("GET /outreach/plan?band=high", async () => {
    const response = await api("/outreach/plan?band=high&limit=5", { token: acadToken });
    expectStatus(response, 200, "/outreach/plan?band=high");
    const plan = validateOutreachPlan(response.body);
    expect(plan.items.length > 0 && plan.items.length <= 5, `outreach high.items: ${plan.items.length}`);
    expect(
      plan.items.every((item) => item.riskBand === "high"),
      "outreach high: item fora da faixa high",
    );
    return `${plan.items.length} planos high`;
  });

  await check("GET /problems?horizon=7 + shape", async () => {
    const response = await api("/problems?horizon=7", { token: acadToken });
    expectStatus(response, 200, "/problems?horizon=7");
    const center = validateProblemCenter(response.body);
    expect(center.horizonDays === 7, `problems.horizonDays: ${center.horizonDays}`);
    expect(center.problems.length > 0, "problems: nenhum problema no seed");
    expect(
      center.problems.every((problem) => problem.predictedWindow.days <= 7),
      "problems: item fora da janela de 7 dias",
    );
    return `${center.summary.total} problemas · ${center.summary.byType.length} tipos · ${center.summary.impactCents} centavos`;
  });

  await check("GET /problems?horizon=30 inclui sinais de treino/inadimplência", async () => {
    const response = await api("/problems?horizon=30", { token: acadToken });
    expectStatus(response, 200, "/problems?horizon=30");
    const center = validateProblemCenter(response.body);
    expect(center.horizonDays === 30, `problems.horizonDays: ${center.horizonDays}`);
    expect(center.summary.total >= 1, "problems 30d: vazio");
    const types = new Set(center.problems.flatMap((problem) => problem.signals));
    expect(
      types.has("training") || types.has("payment"),
      `problems 30d: tipos ${[...types].join(", ")}`,
    );
    return `${center.summary.total} problemas · sinais ${[...types].join(", ")}`;
  });

  await check("GET /problems?domain=equipment filtra o domínio", async () => {
    const response = await api("/problems?horizon=90&domain=equipment", { token: acadToken });
    expectStatus(response, 200, "/problems?domain=equipment");
    const center = validateProblemCenter(response.body);
    expect(center.problems.length > 0, "problems equipment: vazio no seed");
    expect(
      center.problems.every((problem) => problem.domain === "equipment"),
      "problems equipment: domínio misturado",
    );
    return `${center.problems.length} problemas de equipamento`;
  });

  await check("POST /problems/:id/state resolve e some da fila", async () => {
    const before = validateProblemCenter(
      (await api("/problems?horizon=90&domain=equipment", { token: acadToken })).body,
    );
    const target = before.problems[0];
    expect(target !== undefined, "problems state: nenhum equipamento para resolver");
    const response = await api(`/problems/${encodeURIComponent(target.id)}/state`, {
      token: acadToken,
      method: "POST",
      body: { status: "resolved", owner: "QA" },
    });
    expectStatus(response, 200, "POST /problems/:id/state");
    const solved = record(response.body, "problem");
    expect(solved.status === "resolved", `problem.status: ${String(solved.status)}`);
    const after = validateProblemCenter(
      (await api("/problems?horizon=90&domain=equipment", { token: acadToken })).body,
    );
    expect(
      !after.problems.some((problem) => problem.id === target.id),
      "problems state: resolvido continua na fila",
    );
    return `${target.id} resolvido e removido`;
  });

  await check("GET /modules lista e bloqueia por plano", async () => {
    const response = await api("/modules", { token: idiomaToken });
    expectStatus(response, 200, "/modules");
    const modules = arr({ modules: response.body }, "modules", "modules");
    expect(modules.length > 0, "modules: vazio");
    const equipment = modules.find((item) => record(item, "module").id === "equipment");
    expect(equipment !== undefined, "modules: equipamentos ausente");
    expect(record(equipment, "module").enabled === false, "modules: escola não deveria ter equipamentos");
    return `${modules.length} módulos, equipamentos bloqueado`;
  });

  await check("GET /training/overview + shape", async () => {
    const response = await api("/training/overview", { token: acadToken });
    expectStatus(response, 200, "/training/overview");
    const bag = record(response.body, "training");
    const summary = record(bag.summary, "training.summary");
    num(summary, "activeStudents", "training.summary");
    num(summary, "withPlan", "training.summary");
    num(summary, "planMissing", "training.summary");
    const items = arr(bag, "items", "training");
    expect(items.length > 0, "training.items: vazio");
    const first = record(items[0], "training.items[0]");
    str(first, "studentId", "training.items[0]");
    str(first, "name", "training.items[0]");
    return `${items.length} alunos no recorte de treino`;
  });

  await check("GET /finance/overview + shape", async () => {
    const response = await api("/finance/overview", { token: acadToken });
    expectStatus(response, 200, "/finance/overview");
    const bag = record(response.body, "finance");
    const summary = record(bag.summary, "finance.summary");
    num(summary, "overdueCents", "finance.summary");
    num(summary, "contractsMonthlyCents", "finance.summary");
    const receivables = arr(bag, "receivables", "finance");
    const contracts = arr(bag, "contracts", "finance");
    expect(receivables.length > 0, "finance.receivables: vazio");
    expect(contracts.length > 0, "finance.contracts: vazio");
    return `${receivables.length} recebíveis · ${contracts.length} contratos`;
  });

  await check("GET /billing/status em modo mock", async () => {
    const response = await api("/billing/status", { token: acadToken });
    expectStatus(response, 200, "/billing/status");
    const bag = record(response.body, "billing");
    expect(bool(bag, "mock", "billing") === true, "billing.mock: esperado true sem ASAAS_API_KEY");
    str(bag, "status", "billing");
    return `${bag.status} · provider ${String(bag.provider)}`;
  });

  await check("POST /billing/checkout + webhook ativa a org", async () => {
    const checkout = await api("/billing/checkout", {
      token: acadToken,
      method: "POST",
      body: { plan: "Rede" },
    });
    expectStatus(checkout, 200, "/billing/checkout");
    const checkoutBag = record(checkout.body, "checkout");
    expect(bool(checkoutBag, "mock", "checkout") === true, "checkout.mock: esperado true");
    const webhook = await api("/webhooks/asaas", {
      method: "POST",
      body: {
        id: `evt_smoke_${Date.now()}`,
        event: "PAYMENT_RECEIVED",
        payment: { externalReference: "acad-movimento" },
      },
    });
    expectStatus(webhook, 200, "/webhooks/asaas");
    const status = await api("/billing/status", { token: acadToken });
    const bag = record(status.body, "billing");
    expect(bag.status === "active", `billing.status após webhook: ${String(bag.status)}`);
    return "checkout mock + webhook active";
  });

  await check("módulo treino bloqueado no plano Essencial", async () => {
    const response = await api("/training/overview", { token: idiomaToken });
    expectStatus(response, 403, "/training/overview escola");
    const error = validateApiError(response.body, "error");
    expect(error.error === "module_locked", `error.error: ${error.error}`);
    return error.message;
  });

  await check("GET /students paginação", async () => {
    const response = await api("/students?page=2&pageSize=10", { token: acadToken });
    expectStatus(response, 200, "/students");
    const bag = record(response.body, "students");
    expect(num(bag, "page", "students") === 2, "students.page: esperado 2");
    expect(num(bag, "pageSize", "students") === 10, "students.pageSize: esperado 10");
    const total = num(bag, "total", "students");
    expect(total >= 25, `students.total: ${total}`);
    const items = arr(bag, "items", "students");
    expect(items.length === 10, `students.items: ${items.length} (esperado 10)`);
    items.forEach((item, index) => validateQueueItem(item, `students.items[${index}]`));
    return `página 2 · ${items.length} de ${total}`;
  });

  await check("GET /students filtros band+unit", async () => {
    const settingsResponse = await api("/settings", { token: acadToken });
    expectStatus(settingsResponse, 200, "/settings");
    const settings = validateSettings(settingsResponse.body);
    const unitId = settings.units[0]?.id ?? "";
    expect(unitId.length > 0, "settings.units[0].id ausente");

    const response = await api(
      `/students?band=mid&unitId=${encodeURIComponent(unitId)}&pageSize=25`,
      { token: acadToken },
    );
    expectStatus(response, 200, "/students?band+unit");
    const bag = record(response.body, "students");
    const items = arr(bag, "items", "students");
    expect(items.length > 0, "students: filtro band=mid+unidade vazio");
    items.forEach((item, index) => {
      const parsed = validateQueueItem(item, `students.items[${index}]`);
      expect(parsed.riskBand === "mid", `students.items[${index}]: band ${parsed.riskBand}`);
      expect(parsed.unitId === unitId, `students.items[${index}]: unit ${parsed.unitId}`);
    });
    return `${items.length} alunos mid na unidade ${unitId}`;
  });

  await check("GET /students/:id detalhe", async () => {
    const list = await api("/students?band=high&pageSize=1", { token: acadToken });
    expectStatus(list, 200, "/students?band=high");
    const first = validateQueueItem(
      arr(record(list.body, "students"), "items", "students")[0],
      "students.items[0]",
    );
    detailId = first.id;
    const response = await api(`/students/${encodeURIComponent(detailId)}`, { token: acadToken });
    expectStatus(response, 200, "/students/:id");
    const detail = validateStudentDetail(response.body);
    expect(detail.id === detailId, `student.id: ${detail.id} != ${detailId}`);
    expect(detail.email.includes("@"), `student.email inválido: ${detail.email}`);
    return `${detail.name} · ${detail.timeline.length} eventos · ${detail.payments.length} parcelas`;
  });

  await check("404 aluno inexistente", async () => {
    const response = await api("/students/stu_nao_existe", { token: acadToken });
    expectStatus(response, 404, "/students/:id inexistente");
    const error = validateApiError(response.body, "error");
    expect(error.error === "not_found", `error.error: ${error.error}`);
    return error.message;
  });

  await check("404 rota /api desconhecida", async () => {
    const response = await api("/rota-que-nao-existe", { token: acadToken });
    expectStatus(response, 404, "/api rota desconhecida");
    const error = validateApiError(response.body, "error");
    expect(error.error === "not_found", `error.error: ${error.error}`);
    return error.message;
  });

  await check("POST /actions + lastAction", async () => {
    const list = await api("/students?band=high&pageSize=50", { token: acadToken });
    expectStatus(list, 200, "/students?band=high");
    const items = arr(record(list.body, "students"), "items", "students").map((item, index) =>
      validateQueueItem(item, `students.items[${index}]`),
    );
    const target = items.find((item) => item.lastAction?.outcome !== "returned");
    expect(target, "actions: nenhum aluno high sem retorno recente");
    const studentId = target.id;

    const response = await api("/actions", {
      token: acadToken,
      method: "POST",
      body: {
        studentId,
        kind: "call",
        outcome: "returned",
        note: "QA smoke: retorno registrado automaticamente.",
      },
    });
    expectStatus(response, 200, "POST /actions");
    const bag = record(response.body, "createAction");
    const action = validateAction(bag.action, "createAction.action");
    expect(action.studentId === studentId, `action.studentId: ${action.studentId}`);
    expect(action.outcome === "returned", `action.outcome: ${action.outcome}`);
    expect(action.note !== null, "action.note: esperado preenchido");
    const student = validateQueueItem(bag.student, "createAction.student");
    expect(student.id === studentId, `createAction.student.id: ${student.id}`);
    expect(student.lastAction !== null, "createAction.student.lastAction: nulo após ação");
    expect(
      student.lastAction?.id === action.id,
      `createAction.student.lastAction.id: ${student.lastAction?.id} != ${action.id}`,
    );
    expect(student.lastAction?.outcome === "returned", "student.lastAction.outcome: esperado returned");

    const detail = await api(`/students/${encodeURIComponent(studentId)}`, { token: acadToken });
    expectStatus(detail, 200, "/students/:id após ação");
    const parsed = validateStudentDetail(detail.body);
    expect(parsed.actions[0]?.id === action.id, "student.actions[0]: ação criada não está no topo");
    return `${action.id} · ${target.name}`;
  });

  await check("POST /actions canal whatsapp", async () => {
    const list = await api("/risk/queue?band=high&limit=5", { token: acadToken });
    expectStatus(list, 200, "/risk/queue para whatsapp");
    const items = arr(record(list.body, "queue"), "items", "queue").map((item, index) =>
      validateQueueItem(item, `queue.items[${index}]`),
    );
    const target = items[0];
    expect(target, "whatsapp: nenhum aluno high no seed");

    const response = await api("/actions", {
      token: acadToken,
      method: "POST",
      body: {
        studentId: target.id,
        kind: "whatsapp",
        outcome: "reached",
        note: "QA smoke: mensagem enviada pelo WhatsApp.",
      },
    });
    expectStatus(response, 200, "POST /actions whatsapp");
    const bag = record(response.body, "createWhatsapp");
    const action = validateAction(bag.action, "createWhatsapp.action");
    expect(action.kind === "whatsapp", `action.kind: ${action.kind}`);
    const student = validateQueueItem(bag.student, "createWhatsapp.student");
    expect(student.lastAction?.kind === "whatsapp", "student.lastAction.kind: esperado whatsapp");
    return `${action.id} · ${target.name}`;
  });

  await check("GET /actions?days=30", async () => {
    const response = await api("/actions?days=30", { token: acadToken });
    expectStatus(response, 200, "/actions");
    expect(Array.isArray(response.body), "actions: array esperado");
    const actions = (response.body as unknown[]).map((action, index) =>
      validateAction(action, `actions[${index}]`),
    );
    expect(actions.length > 0, "actions: lista vazia no seed");
    const sorted = actions.every(
      (action, index) =>
        index === 0 ||
        String(actions[index - 1]?.createdAt) >= String(action.createdAt),
    );
    expect(sorted, "actions: ordem decrescente por createdAt esperada");
    return `${actions.length} ações nos últimos 30 dias`;
  });

  await check("GET /analytics/map + shape", async () => {
    const response = await api("/analytics/map", { token: acadToken });
    expectStatus(response, 200, "/analytics/map");
    const map = validateMap(response.body);
    return `${map.byModality.length} modalidades · ${map.bySlot.length} faixas · ${map.classes.length} turmas`;
  });

  await check("GET /analytics/recovery + shape", async () => {
    const response = await api("/analytics/recovery?days=30", { token: acadToken });
    expectStatus(response, 200, "/analytics/recovery");
    const recovery = validateRecovery(response.body);
    expect(recovery.periodDays === 30, `recovery.periodDays: ${recovery.periodDays}`);
    return `${recovery.contacted} contatados · ${recovery.returned} retornos · ${recovery.conversionPct}%`;
  });

  let originalWeights: SettingsResponse["weights"] | null = null;
  let originalCombo = 1;
  let originalThresholds = { high: 70, mid: 45 };

  await check("GET /settings + shape", async () => {
    const response = await api("/settings", { token: acadToken });
    expectStatus(response, 200, "/settings");
    const settings = validateSettings(response.body);
    originalWeights = { ...settings.weights };
    originalCombo = settings.comboMultiplier;
    originalThresholds = { ...settings.thresholds };
    expect(settings.weightsTotal === 100, `settings.weightsTotal: ${settings.weightsTotal}`);
    return `soma ${settings.weightsTotal} · combo ${settings.comboMultiplier} · ${settings.units.length} unidades`;
  });

  await check("PUT /settings/weights (soma 100)", async () => {
    expect(originalWeights, "settings: pesos originais não capturados");
    const changed = {
      recency: 30,
      frequencyDrop: 25,
      payment: 20,
      tenure: 10,
      scheduleChange: 8,
      assessment: 7,
    };
    const response = await api("/settings/weights", {
      token: acadToken,
      method: "PUT",
      body: { weights: changed, comboMultiplier: 1.15, thresholds: { high: 70, mid: 45 } },
    });
    expectStatus(response, 200, "PUT /settings/weights");
    const settings = validateSettings(response.body);
    expect(settings.weights.recency === 30, `settings.weights.recency: ${settings.weights.recency}`);
    expect(settings.weights.assessment === 7, `settings.weights.assessment: ${settings.weights.assessment}`);
    expect(settings.weightsTotal === 100, `settings.weightsTotal: ${settings.weightsTotal}`);

    const restore = await api("/settings/weights", {
      token: acadToken,
      method: "PUT",
      body: {
        weights: originalWeights,
        comboMultiplier: originalCombo,
        thresholds: originalThresholds,
      },
    });
    expectStatus(restore, 200, "PUT /settings/weights (restaurar)");
    const restored = validateSettings(restore.body);
    expect(
      JSON.stringify(restored.weights) === JSON.stringify(originalWeights),
      "settings: pesos originais não restaurados",
    );
    return "recalculou e restaurou os pesos originais";
  });

  await check("422 pesos somando 99", async () => {
    expect(originalWeights, "settings: pesos originais não capturados");
    const invalid = { ...originalWeights, recency: originalWeights.recency - 1 };
    const response = await api("/settings/weights", {
      token: acadToken,
      method: "PUT",
      body: { weights: invalid },
    });
    expectStatus(response, 422, "PUT /settings/weights (99)");
    const error = validateApiError(response.body, "error");
    expect(error.error === "unprocessable", `error.error: ${error.error}`);
    return error.message;
  });

  await check("400 corpo inválido", async () => {
    const response = await api("/actions", {
      token: acadToken,
      method: "POST",
      body: { studentId: detailId },
    });
    expectStatus(response, 400, "POST /actions inválido");
    const error = validateApiError(response.body, "error");
    expect(error.error === "bad_request", `error.error: ${error.error}`);
    return error.message;
  });

  const csv = readFileSync(resolve(here, "../../docs/exemplos/alunos-exemplo.csv"), "utf8");

  await check("POST /import/preview (CSV de exemplo)", async () => {
    const response = await api("/import/preview", {
      token: acadToken,
      method: "POST",
      body: { fileName: "alunos-exemplo.csv", csv },
    });
    expectStatus(response, 200, "/import/preview");
    const preview = validatePreview(response.body);
    expect(preview.totalRows === 8, `preview.totalRows: ${preview.totalRows} (esperado 8)`);
    expect(preview.canCommit, "preview.canCommit: esperado true");
    expect(preview.mapping.name === "nome", `preview.mapping.name: ${preview.mapping.name}`);
    expect(preview.mapping.email === "email", `preview.mapping.email: ${preview.mapping.email}`);
    expect(
      preview.mapping.lastVisitAt === "ultimo_acesso",
      `preview.mapping.lastVisitAt: ${preview.mapping.lastVisitAt}`,
    );
    expect(preview.sample.length === 5, `preview.sample: ${preview.sample.length}`);
    return `${preview.totalRows} linhas · ${preview.detectedColumns.length} colunas`;
  });

  await check("POST /import/commit + histórico", async () => {
    const response = await api("/import/commit", {
      token: acadToken,
      method: "POST",
      body: { fileName: "qa-smoke.csv", csv },
    });
    expectStatus(response, 200, "/import/commit");
    const commit = validateCommit(response.body);
    expect(
      commit.rows === commit.inserted + commit.updated + commit.skipped,
      `commit: ${commit.rows} linhas != ${commit.inserted}+${commit.updated}+${commit.skipped}`,
    );
    expect(commit.fileName === "qa-smoke.csv", `commit.fileName: ${commit.fileName}`);

    const settingsResponse = await api("/settings", { token: acadToken });
    expectStatus(settingsResponse, 200, "/settings após commit");
    const settings = validateSettings(settingsResponse.body);
    expect(
      settings.importHistory.some((entry) => entry.fileName === "qa-smoke.csv"),
      "settings.importHistory: importação não registrada",
    );
    return `${commit.inserted} inseridos · ${commit.updated} atualizados · ${commit.skipped} ignorados`;
  });

  /* ---------------------------------------------------------------- */
  /* E-mail de segunda                                                 */
  /* ---------------------------------------------------------------- */

  let acadEmailSettings: EmailSettingsResponse | null = null;

  await check("GET /emails/settings", async () => {
    const response = await api("/emails/settings", { token: acadToken });
    expectStatus(response, 200, "/emails/settings");
    const parsed = validateEmailSettings(response.body);
    acadEmailSettings = parsed;
    const settings = parsed.settings;

    expect(settings.provider === "preview", `emailSettings.provider: ${settings.provider} (sem RESEND_API_KEY)`);
    expect(settings.weekday === 1, `emailSettings.weekday: ${settings.weekday} (esperado 1)`);
    expect(settings.hour === 7, `emailSettings.hour: ${settings.hour} (esperado 7)`);
    expect(settings.timezone === "America/Sao_Paulo", `emailSettings.timezone: ${settings.timezone}`);
    expect(settings.nextSendAt !== null, "emailSettings.nextSendAt: nulo");
    const next = Date.parse(settings.nextSendAt as string);
    expect(next > Date.now(), `emailSettings.nextSendAt no passado: ${settings.nextSendAt}`);
    expect(Number.isNaN(Date.parse(settings.nextSendAt as string)) === false, "nextSendAt não é ISO");
    return `${settings.provider} · próxima ${settings.nextSendAt} · ${settings.recipients.length} destinatário(s)`;
  });

  await check("GET /emails/preview", async () => {
    const response = await api("/emails/preview", { token: acadToken });
    expectStatus(response, 200, "/emails/preview");
    const preview = validateEmailPreview(response.body);

    expect(preview.subject.includes("em jogo"), `preview.subject: ${preview.subject}`);
    expect(preview.itemCount === 5, `preview.itemCount: ${preview.itemCount} (esperado 5)`);
    expect(preview.html.length > 6_000, `preview.html: ${preview.html.length} B (esperado > 6000)`);
    expect(!/undefined|\bNaN\b/.test(preview.html), "preview.html contém undefined/NaN");
    expect(!/undefined|\bNaN\b/.test(preview.text), "preview.text contém undefined/NaN");
    for (const number of ["01", "02", "03", "04", "05"]) {
      expect(preview.html.includes(`>${number}</td>`), `preview.html: bloco ${number} ausente`);
    }
    return `${preview.subject} · ${preview.html.length} B de HTML`;
  });

  await check("POST /emails/send (prévia em disco)", async () => {
    const response = await api("/emails/send", {
      token: acadToken,
      method: "POST",
      body: {},
    });
    expectStatus(response, 200, "/emails/send");
    const sent = validateSendEmail(response.body);

    expect(sent.preview === true, `send.preview: ${sent.preview}`);
    expect(sent.log.status === "preview", `send.log.status: ${sent.log.status}`);
    expect(sent.log.itemCount === 5, `send.log.itemCount: ${sent.log.itemCount}`);
    expect(sent.outboxFile !== null, "send.outboxFile: nulo no modo prévia");
    expect(existsSync(sent.outboxFile as string), `outbox não existe em disco: ${sent.outboxFile}`);
    const html = readFileSync(sent.outboxFile as string, "utf8");
    expect(html.length > 6_000, `outbox HTML: ${html.length} B`);
    expect(!/undefined|\bNaN\b/.test(html), "outbox HTML contém undefined/NaN");
    return `${sent.log.id} · ${(sent.outboxFile as string).split(/[\\/]/).pop()}`;
  });

  await check("GET /emails/log", async () => {
    const response = await api("/emails/log?limit=5", { token: acadToken });
    expectStatus(response, 200, "/emails/log");
    expect(Array.isArray(response.body), "/emails/log: array esperado");
    const entries = (response.body as unknown[]).map((entry, index) =>
      validateEmailLogEntry(entry, `emailLog[${index}]`),
    );
    expect(entries.length >= 1, "/emails/log: nenhum registro após o envio");
    const last = entries[0];
    expect(last?.status === "preview", `emailLog[0].status: ${last?.status}`);
    expect(last?.subject.includes("em jogo") === true, `emailLog[0].subject: ${last?.subject}`);
    expect(last?.itemCount === 5, `emailLog[0].itemCount: ${last?.itemCount}`);
    return `${entries.length} registro(s) · último ${last?.status}`;
  });

  await check("PUT /emails/settings (2 destinatários)", async () => {
    const recipients = ["gestao@academiamovimento.com.br", "dono@academiamovimento.com.br"];
    const response = await api("/emails/settings", {
      token: acadToken,
      method: "PUT",
      body: { recipients },
    });
    expectStatus(response, 200, "PUT /emails/settings");
    const parsed = validateEmailSettings(response.body);
    expect(
      JSON.stringify(parsed.settings.recipients) === JSON.stringify(recipients),
      `settings.recipients: ${parsed.settings.recipients.join(", ")}`,
    );

    const reread = await api("/emails/settings", { token: acadToken });
    expectStatus(reread, 200, "GET /emails/settings após PUT");
    const persisted = validateEmailSettings(reread.body);
    expect(
      JSON.stringify(persisted.settings.recipients) === JSON.stringify(recipients),
      "settings.recipients: PUT não persistiu",
    );
    acadEmailSettings = persisted;
    return recipients.join(", ");
  });

  const invalidEmailSettings: { name: string; body: unknown }[] = [
    { name: "422 destinatários vazios", body: { recipients: [] } },
    { name: "422 e-mail inválido", body: { recipients: ["nao-e-email"] } },
    {
      name: "422 11 destinatários",
      body: { recipients: Array.from({ length: 11 }, (_, index) => `dono${index}@exemplo.com.br`) },
    },
    { name: "422 weekday 7", body: { weekday: 7 } },
    { name: "422 hour 24", body: { hour: 24 } },
  ];

  for (const invalid of invalidEmailSettings) {
    await check(invalid.name, async () => {
      const response = await api("/emails/settings", {
        token: acadToken,
        method: "PUT",
        body: invalid.body,
      });
      expectStatus(response, 422, `PUT /emails/settings (${invalid.name})`);
      const error = validateApiError(response.body, "error");
      expect(error.error === "unprocessable", `error.error: ${error.error}`);
      return error.message;
    });
  }

  await check("isolamento de preferências de e-mail", async () => {
    expect(acadEmailSettings, "emailSettings: preferências da academia não capturadas");
    const idiomaResponse = await api("/emails/settings", { token: idiomaToken });
    expectStatus(idiomaResponse, 200, "/emails/settings (escola)");
    const idioma = validateEmailSettings(idiomaResponse.body);
    expect(
      idioma.settings.recipients.every((recipient) => recipient.includes("idiomashorizonte")),
      `emailSettings escola: ${idioma.settings.recipients.join(", ")}`,
    );
    expect(
      idioma.settings.recipients.every(
        (recipient) => !acadEmailSettings?.settings.recipients.includes(recipient),
      ),
      "preferências da academia vazaram para a escola",
    );

    const patch = await api("/emails/settings", {
      token: idiomaToken,
      method: "PUT",
      body: { recipients: ["outro@idiomashorizonte.com.br"] },
    });
    expectStatus(patch, 200, "PUT /emails/settings (escola)");
    const acadReread = await api("/emails/settings", { token: acadToken });
    expectStatus(acadReread, 200, "GET /emails/settings (academia após PUT da escola)");
    const acad = validateEmailSettings(acadReread.body);
    expect(
      JSON.stringify(acad.settings.recipients) ===
        JSON.stringify(acadEmailSettings?.settings.recipients),
      "PUT da escola alterou os destinatários da academia",
    );

    const restore = await api("/emails/settings", {
      token: idiomaToken,
      method: "PUT",
      body: { recipients: idioma.settings.recipients },
    });
    expectStatus(restore, 200, "PUT /emails/settings (restaurar escola)");
    return `academia ${acad.settings.recipients.length} · escola ${idioma.settings.recipients.length}`;
  });

  await check("POST /emails/send dryRun não grava log", async () => {
    const before = await api("/emails/log?limit=100", { token: acadToken });
    expectStatus(before, 200, "/emails/log antes do dryRun");
    const beforeCount = (before.body as unknown[]).length;
    const response = await api("/emails/send", {
      token: acadToken,
      method: "POST",
      body: { dryRun: true },
    });
    expectStatus(response, 200, "/emails/send dryRun");
    const sent = validateSendEmail(response.body);
    expect(sent.preview === true, `dryRun.preview: ${sent.preview}`);
    expect(sent.outboxFile === null, `dryRun.outboxFile: ${sent.outboxFile}`);
    const after = await api("/emails/log?limit=100", { token: acadToken });
    expectStatus(after, 200, "/emails/log após o dryRun");
    const afterCount = (after.body as unknown[]).length;
    expect(afterCount === beforeCount, `dryRun gravou log (${beforeCount} → ${afterCount})`);
    return `dryRun devolveu ${sent.log.itemCount} itens sem gravar log`;
  });

  await check("isolamento entre organizações", async () => {
    const idiomaList = await api("/students?pageSize=1", { token: idiomaToken });
    expectStatus(idiomaList, 200, "/students (escola)");
    const idiomaItem = validateQueueItem(
      arr(record(idiomaList.body, "students"), "items", "students")[0],
      "students.items[0]",
    );
    idiomaStudentId = idiomaItem.id;

    const cross = await api(`/students/${encodeURIComponent(idiomaStudentId)}`, {
      token: acadToken,
    });
    expectStatus(cross, 404, "aluno da escola com token da academia");
    const error = validateApiError(cross.body, "error");
    expect(error.error === "not_found", `error.error: ${error.error}`);

    const own = await api(`/students/${encodeURIComponent(idiomaStudentId)}`, {
      token: idiomaToken,
    });
    expectStatus(own, 200, "aluno da escola com token da escola");

    const idiomaDashboard = await api("/dashboard", { token: idiomaToken });
    expectStatus(idiomaDashboard, 200, "/dashboard (escola)");
    const dashboard = validateDashboard(idiomaDashboard.body);
    expect(
      dashboard.org.id === "idiomas-horizonte",
      `dashboard.org.id: ${dashboard.org.id}`,
    );
    expect(
      dashboard.stats.activeStudents === idiomaOrg?.students,
      `dashboard.stats.activeStudents: ${dashboard.stats.activeStudents} != ${idiomaOrg?.students}`,
    );

    const crossAction = await api("/actions", {
      token: acadToken,
      method: "POST",
      body: { studentId: idiomaStudentId, kind: "call", outcome: "reached" },
    });
    expectStatus(crossAction, 404, "ação em aluno de outra org");
    return `aluno ${idiomaStudentId} invisível para a academia`;
  });

  await check("POST /admin/reseed restaura o seed", async () => {
    if (process.env.NODE_ENV === "production") {
      return "ignorado: NODE_ENV=production";
    }
    const response = await api("/admin/reseed", { token: acadToken, method: "POST" });
    expectStatus(response, 200, "/admin/reseed");
    const bag = record(response.body, "reseed");
    expect(bool(bag, "ok", "reseed"), "reseed.ok: esperado true");
    expect(Array.isArray(bag.organizations), "reseed.organizations: array esperado");

    const health = await api("/health");
    expectStatus(health, 200, "/health após reseed");
    const stats = record(health.body, "health");
    const students = num(stats, "students", "health");
    expect(students === 1660, `health.students após reseed: ${students} (esperado 1660)`);
    return "banco restaurado ao estado do seed";
  });

  /* ---------------------------------------------------------------- */
  /* Relatório                                                         */
  /* ---------------------------------------------------------------- */

  const nameWidth = Math.max(28, ...results.map((result) => result.name.length));
  const failed = results.filter((result) => !result.ok);
  console.log("");
  console.log(`${"VERIFICAÇÃO".padEnd(nameWidth)}  RESULTADO  DETALHE`);
  console.log(`${"-".repeat(nameWidth)}  ---------  ${"-".repeat(48)}`);
  for (const result of results) {
    console.log(
      `${result.name.padEnd(nameWidth)}  ${(result.ok ? "PASS" : "FAIL").padEnd(9)}  ${result.detail}`,
    );
  }
  console.log("");
  console.log(
    `${results.length - failed.length}/${results.length} verificações PASS · ${failed.length} FAIL`,
  );

  if (failed.length > 0) {
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  console.error("\nSmoke test interrompido:", error);
  process.exitCode = 1;
});
