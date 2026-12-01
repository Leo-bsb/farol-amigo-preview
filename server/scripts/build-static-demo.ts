/**
 * Gera o snapshot usado pela prévia estática do GitHub Pages.
 *
 * Uso:
 *   npm run seed
 *   npx tsx server/scripts/build-static-demo.ts
 *
 * O JSON vai para `web/public/demo-data.json` e é lido em runtime pelo cliente
 * de demo. Nenhum dado real de cliente entra aqui: é o seed fictício.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type {
  ActionRecord,
  BillingEvent,
  BillingStatusResponse,
  DashboardResponse,
  EmailLogEntry,
  EmailPreviewResponse,
  EmailSettingsResponse,
  FinanceOverviewResponse,
  MapResponse,
  OrgSummary,
  OutreachPlanResponse,
  ProblemCenterResponse,
  QueueItem,
  RecoveryResponse,
  SettingsResponse,
  StudentDetail,
  TrainingOverviewResponse,
} from "../../shared/contracts.js";
import {
  getDashboard,
  getMapAnalytics,
  getOrgSummary,
  getRecoveryAnalytics,
} from "../src/services/analytics.js";
import {
  getEmailSettings,
  buildWeeklyDigest,
  listEmailLog,
} from "../src/services/email.js";
import { getBillingStatus, listBillingEvents } from "../src/services/asaas.js";
import { getFinanceOverview } from "../src/services/finance.js";
import { getOutreachPlan } from "../src/services/outreach-plan.js";
import { getProblemCenter } from "../src/services/problems.js";
import { buildSettingsResponse } from "../src/services/settings.js";
import { getTrainingOverview } from "../src/services/training.js";
import {
  getStudentDetail,
  listActionRecords,
  listQueueItems,
} from "../src/services/students.js";

const here = dirname(fileURLToPath(import.meta.url));
const output = resolve(here, "../../web/public/demo-data.json");
const orgId = process.env.DEMO_ORG?.trim() || "acad-movimento";

interface StaticDemoData {
  generatedAt: string;
  orgs: OrgSummary[];
  org: OrgSummary;
  dashboard: DashboardResponse;
  map: MapResponse;
  recovery: Record<string, RecoveryResponse>;
  outreach: {
    all: OutreachPlanResponse;
    high: OutreachPlanResponse;
  };
  problems: Record<string, ProblemCenterResponse>;
  training: TrainingOverviewResponse;
  finance: FinanceOverviewResponse;
  billing: BillingStatusResponse;
  billingEvents: BillingEvent[];
  students: {
    items: QueueItem[];
    total: number;
  };
  details: Record<string, StudentDetail>;
  settings: SettingsResponse;
  emailSettings: EmailSettingsResponse;
  emailPreview: EmailPreviewResponse;
  emailLog: EmailLogEntry[];
  actions: ActionRecord[];
}

function main(): void {
  const started = Date.now();
  const org = getOrgSummary(orgId);
  const dashboard = getDashboard(orgId);
  const map = getMapAnalytics(orgId);
  const recovery: Record<string, RecoveryResponse> = {
    "30": getRecoveryAnalytics(orgId, 30),
    "60": getRecoveryAnalytics(orgId, 60),
    "90": getRecoveryAnalytics(orgId, 90),
  };

  const outreachAll = getOutreachPlan(orgId, { limit: 100 });
  const outreachHigh = getOutreachPlan(orgId, { band: "high", limit: 100 });
  const problems = {
    "7": getProblemCenter(orgId, 7),
    "30": getProblemCenter(orgId, 30),
    "90": getProblemCenter(orgId, 90),
  };

  // A prévia cobre a fila acionável (alto + médio), não a base inteira de 780
  // alunos. A lista e os detalhes são coerentes entre si.
  const students = listQueueItems(orgId, { bands: ["high", "mid"], limit: 500 }).items;
  const details: Record<string, StudentDetail> = {};
  for (const student of students) {
    const detail = getStudentDetail(orgId, student.id);
    if (detail) details[student.id] = detail;
  }

  const training = getTrainingOverview(orgId);
  const actionableIds = new Set(students.map((student) => student.id));
  const trainingItems = training.items.filter((item) => actionableIds.has(item.studentId));
  const instructorMap = new Map<string, { name: string; students: number; overdue: number; missing: number }>();
  for (const item of trainingItems) {
    const name = item.instructor ?? "Sem professor";
    const bucket = instructorMap.get(name) ?? { name, students: 0, overdue: 0, missing: 0 };
    bucket.students += 1;
    if (item.planStatus === "stale") bucket.overdue += 1;
    if (item.planStatus === "missing") bucket.missing += 1;
    instructorMap.set(name, bucket);
  }
  const trainingPreview: TrainingOverviewResponse = {
    ...training,
    summary: {
      activeStudents: trainingItems.length,
      withPlan: trainingItems.filter((item) => item.planStatus !== "missing").length,
      planMissing: trainingItems.filter((item) => item.planStatus === "missing").length,
      planStale: trainingItems.filter((item) => item.planStatus === "stale").length,
      assessmentOverdue: trainingItems.filter((item) => item.assessmentStatus === "overdue").length,
      assessmentDueSoon: trainingItems.filter((item) => item.assessmentStatus === "due").length,
      adherenceLow: trainingItems.filter((item) => item.flags.includes("adherence_low")).length,
    },
    instructors: [...instructorMap.values()].sort(
      (a, b) => b.students - a.students || a.name.localeCompare(b.name, "pt-BR"),
    ),
    items: trainingItems,
  };

  const digest = buildWeeklyDigest(orgId);
  const emailSettings: EmailSettingsResponse = {
    org,
    settings: getEmailSettings(orgId),
  };
  const emailPreview: EmailPreviewResponse = {
    subject: digest.subject,
    html: digest.html,
    text: digest.text,
    recipientCount: digest.recipients.length,
    itemCount: digest.itemCount,
    valueAtRiskCents: digest.valueAtRiskCents,
  };

  const data: StaticDemoData = {
    generatedAt: new Date().toISOString(),
    orgs: [org],
    org,
    dashboard,
    map,
    recovery,
    outreach: { all: outreachAll, high: outreachHigh },
    problems,
    training: trainingPreview,
    finance: getFinanceOverview(orgId),
    billing: getBillingStatus(orgId),
    billingEvents: listBillingEvents(orgId),
    students: { items: students, total: students.length },
    details,
    settings: buildSettingsResponse(orgId),
    emailSettings,
    emailPreview,
    emailLog: listEmailLog(orgId, 20),
    actions: listActionRecords(orgId, 30),
  };

  mkdirSync(dirname(output), { recursive: true });
  const json = JSON.stringify(data);
  writeFileSync(output, json, "utf8");

  const mb = (json.length / 1024 / 1024).toLocaleString("pt-BR", {
    maximumFractionDigits: 2,
  });
  console.log(
    `Prévia estática gerada para ${org.name}: ${students.length} alunos acionáveis, ` +
      `${Object.keys(details).length} fichas, ${mb} MB em ${output} (${Date.now() - started} ms).`,
  );
}

main();
