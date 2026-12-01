/**
 * Cliente da prévia estática (GitHub Pages).
 *
 * O GitHub Pages não roda a API Express/SQLite. Este módulo carrega um snapshot
 * real do seed e responde às mesmas rotas que `lib/api.ts` consome. Escritas
 * (ações, e-mail, pesos, importação) são simuladas em memória: servem para
 * apresentar o fluxo, não para persistir dados.
 */

import type {
  ActionRecord,
  AssessmentRecord,
  BillingEvent,
  BillingStatusResponse,
  CreateActionRequest,
  CreateActionResponse,
  CreateAssessmentRequest,
  CreateAssessmentResponse,
  CreateCheckoutRequest,
  CreateCheckoutResponse,
  CreateRenegotiationRequest,
  DashboardResponse,
  EmailLogEntry,
  EmailPreviewResponse,
  EmailSettingsResponse,
  FinanceOverviewResponse,
  ImportCommitResponse,
  ImportPreviewResponse,
  MapResponse,
  OrgSummary,
  OutreachPlanResponse,
  ProblemCenterResponse,
  QueueItem,
  RecoveryResponse,
  RenegotiationRecord,
  SendEmailResponse,
  SessionResponse,
  SettingsResponse,
  StudentDetail,
  SupplierContractItem,
  TrainingOverviewResponse,
  TrainingStudent,
  UpdateEmailSettingsRequest,
  UpdateWeightsRequest,
  UpsertSupplierContractRequest,
  UpsertTrainingPlanRequest,
} from "@shared/contracts";

interface StaticDemoData {
  generatedAt: string;
  orgs: OrgSummary[];
  org: OrgSummary;
  dashboard: DashboardResponse;
  map: MapResponse;
  recovery: Record<string, RecoveryResponse>;
  outreach: { all: OutreachPlanResponse; high: OutreachPlanResponse };
  problems: Record<string, ProblemCenterResponse>;
  training: TrainingOverviewResponse;
  finance: FinanceOverviewResponse;
  billing: BillingStatusResponse;
  billingEvents: BillingEvent[];
  students: { items: QueueItem[]; total: number };
  details: Record<string, StudentDetail>;
  settings: SettingsResponse;
  emailSettings: EmailSettingsResponse;
  emailPreview: EmailPreviewResponse;
  emailLog: EmailLogEntry[];
  actions: ActionRecord[];
}

interface DemoRequestOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: unknown;
  public?: boolean;
}

let dataPromise: Promise<StaticDemoData> | null = null;
let store: StaticDemoData | null = null;

async function loadData(): Promise<StaticDemoData> {
  if (!dataPromise) {
    const base = import.meta.env.BASE_URL.endsWith("/")
      ? import.meta.env.BASE_URL
      : `${import.meta.env.BASE_URL}/`;
    dataPromise = fetch(`${base}demo-data.json`, { headers: { Accept: "application/json" } })
      .then((response) => {
        if (!response.ok) {
          throw new Error(`Não foi possível carregar a prévia (${response.status}).`);
        }
        return response.json() as Promise<StaticDemoData>;
      })
      .then((data) => {
        store = structuredClone(data);
        return data;
      });
  }
  return dataPromise;
}

function current(): StaticDemoData {
  if (!store) throw new Error("Prévia ainda não carregada.");
  return store;
}

function queryOf(path: string): { pathname: string; params: URLSearchParams } {
  const [pathname = "", search = ""] = path.split("?");
  return { pathname, params: new URLSearchParams(search) };
}

function matchesBand(item: QueueItem, band: string | null): boolean {
  return !band || item.riskBand === band;
}

function matchesSearch(item: QueueItem, term: string): boolean {
  if (!term) return true;
  const needle = term.toLowerCase();
  return (
    item.name.toLowerCase().includes(needle) ||
    item.phone.toLowerCase().includes(needle) ||
    (item.className ?? "").toLowerCase().includes(needle)
  );
}

function filterStudents(params: URLSearchParams): QueueItem[] {
  const band = params.get("band");
  const unitId = params.get("unitId");
  const search = (params.get("search") ?? "").trim();
  return current().students.items.filter(
    (item) =>
      matchesBand(item, band) &&
      (!unitId || item.unitId === unitId) &&
      matchesSearch(item, search),
  );
}

function updateStudentEverywhere(student: QueueItem, action: ActionRecord): void {
  const s = current();
  const apply = (item: QueueItem): QueueItem =>
    item.id === student.id ? { ...item, lastAction: action } : item;

  s.students.items = s.students.items.map(apply);
  s.dashboard.queue = s.dashboard.queue.map(apply);
  s.outreach.all.items = s.outreach.all.items.map(apply);
  s.outreach.high.items = s.outreach.high.items.map(apply);
  if (s.details[student.id]) {
    s.details[student.id] = { ...s.details[student.id], lastAction: action };
  }
  s.actions = [action, ...s.actions];
}

function demoId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function createAction(body: CreateActionRequest): CreateActionResponse {
  const s = current();
  const student = s.students.items.find((item) => item.id === body.studentId);
  if (!student) throw new Error("Aluno não encontrado na prévia.");

  const action: ActionRecord = {
    id: demoId("act_demo"),
    studentId: student.id,
    studentName: student.name,
    kind: body.kind,
    outcome: body.outcome,
    note: body.note ?? null,
    createdBy: "Gestor demo",
    createdAt: new Date().toISOString(),
  };

  updateStudentEverywhere(student, action);
  return {
    action,
    student: { ...student, lastAction: action },
  };
}

function updateEmailSettingsPatch(patch: UpdateEmailSettingsRequest): EmailSettingsResponse {
  const s = current();
  s.emailSettings = {
    ...s.emailSettings,
    settings: {
      ...s.emailSettings.settings,
      ...patch,
      lastSentAt: s.emailSettings.settings.lastSentAt,
    },
  };
  return s.emailSettings;
}

function updateWeightsPatch(body: UpdateWeightsRequest): SettingsResponse {
  const s = current();
  const total = Object.values(body.weights).reduce((sum, value) => sum + value, 0);
  s.settings = {
    ...s.settings,
    weights: body.weights,
    weightsTotal: Math.round(total * 10) / 10,
    comboMultiplier: body.comboMultiplier ?? s.settings.comboMultiplier,
    thresholds: body.thresholds ?? s.settings.thresholds,
  };
  return s.settings;
}

function previewImport(fileName: string, csv: string): ImportPreviewResponse {
  const rows = Math.max(0, csv.split(/\r?\n/).filter((line) => line.trim()).length - 1);
  return {
    fileName,
    detectedColumns: [
      "nome",
      "email",
      "telefone",
      "plano",
      "valor",
      "entrada",
      "ultimo_acesso",
    ],
    mapping: {
      name: "nome",
      email: "email",
      phone: "telefone",
      planName: "plano",
      planValue: "valor",
      joinedAt: "entrada",
      lastVisitAt: "ultimo_acesso",
    },
    totalRows: rows,
    sample: [],
    warnings: ["Prévia estática: o commit não altera a base real."],
    canCommit: rows > 0,
  };
}

function createPreviewLog(subject: string, recipients: string[]): EmailLogEntry {
  return {
    id: demoId("eml_demo"),
    sentAt: new Date().toISOString(),
    status: "preview",
    provider: "preview",
    recipients,
    subject,
    itemCount: current().emailPreview.itemCount,
    error: null,
  };
}

function demoToday(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDaysDemo(iso: string, days: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

function refreshTrainingFlags(item: TrainingStudent): void {
  const today = demoToday();
  const flags = new Set(item.flags);
  for (const flag of [...flags]) {
    if (
      flag.startsWith("plan_") ||
      flag.startsWith("assessment_") ||
      flag === "adherence_low"
    ) {
      flags.delete(flag);
    }
  }
  if (item.planStatus === "missing") flags.add("plan_missing");
  if (item.planStatus === "stale") flags.add("plan_stale");
  if (item.nextReviewAt && item.nextReviewAt <= addDaysDemo(today, 7)) {
    flags.add("plan_review_due");
  }
  if (item.assessmentStatus === "missing") flags.add("assessment_missing");
  if (item.assessmentStatus === "overdue") flags.add("assessment_overdue");
  if (item.assessmentStatus === "due") flags.add("assessment_due_soon");
  if (item.adherencePct !== null && item.adherencePct < 60) flags.add("adherence_low");
  item.flags = [...flags];
}

function trainingItem(studentId: string): TrainingStudent {
  const item = current().training.items.find((entry) => entry.studentId === studentId);
  if (!item) throw new Error("Aluno indisponível nesta prévia.");
  return item;
}

function updateTrainingPlanDemo(
  studentId: string,
  body: UpsertTrainingPlanRequest,
): TrainingStudent {
  const item = trainingItem(studentId);
  item.instructor = body.instructor ?? item.instructor;
  item.planStatus = body.status ?? "active";
  item.planUpdatedAt = demoToday();
  item.prescribedSessionsPerWeek =
    body.prescribedSessionsPerWeek ?? item.prescribedSessionsPerWeek;
  item.nextReviewAt =
    body.nextReviewAt ?? addDaysDemo(demoToday(), 90);
  item.adherencePct =
    item.prescribedSessionsPerWeek && item.prescribedSessionsPerWeek > 0
      ? item.adherencePct
      : null;
  refreshTrainingFlags(item);
  return item;
}

function createAssessmentDemo(body: CreateAssessmentRequest): CreateAssessmentResponse {
  const item = trainingItem(body.studentId);
  const date = body.date ?? demoToday();
  const nextDueAt =
    body.nextDueAt ?? addDaysDemo(date, 120);
  const assessment: AssessmentRecord = {
    id: demoId("asm_demo"),
    studentId: body.studentId,
    date,
    type: body.type ?? "periodic",
    professional: body.professional ?? item.instructor,
    nextDueAt,
  };
  item.lastAssessmentAt = date;
  item.assessmentDueAt = nextDueAt;
  const delta = Math.round(
    (Date.parse(`${nextDueAt}T00:00:00Z`) - Date.parse(`${demoToday()}T00:00:00Z`)) /
      86_400_000,
  );
  item.assessmentStatus = delta < 0 ? "overdue" : delta <= 7 ? "due" : "ok";
  refreshTrainingFlags(item);
  return { assessment, training: item };
}

function matchesTrainingStatus(item: TrainingStudent, status: string): boolean {
  if (!status || status === "all") return true;
  if (status === "missing") return item.planStatus === "missing";
  if (status === "stale") return item.planStatus === "stale";
  if (status === "assessment_overdue") return item.assessmentStatus === "overdue";
  if (status === "assessment_due") return item.assessmentStatus === "due";
  if (status === "adherence_low") return item.flags.includes("adherence_low");
  return true;
}

function recalcFinanceSummary(): void {
  const finance = current().finance;
  const overdue = finance.receivables.filter((item) => item.status === "late");
  const dueSoon = finance.receivables.filter((item) => item.status === "open");
  const active = finance.contracts.filter(
    (contract) => contract.status === "active" || contract.status === "expiring",
  );
  const today = demoToday();
  finance.summary.overdueCents = overdue.reduce((sum, item) => sum + item.amountCents, 0);
  finance.summary.overdueStudents = overdue.length;
  finance.summary.cardFailed = finance.receivables.filter(
    (item) => item.cardStatus === "failed",
  ).length;
  finance.summary.dueSoonCents = dueSoon.reduce((sum, item) => sum + item.amountCents, 0);
  finance.summary.contractsMonthlyCents = active.reduce(
    (sum, contract) => sum + contract.monthlyValueCents,
    0,
  );
  finance.summary.contractsRenewing = finance.contracts.filter(
    (contract) =>
      contract.status !== "cancelled" &&
      contract.autoRenew &&
      contract.endsAt !== null &&
      contract.endsAt <= addDaysDemo(today, 30),
  ).length;
  finance.summary.contractsAdjusting = finance.contracts.filter(
    (contract) =>
      contract.status !== "cancelled" &&
      contract.nextAdjustmentAt !== null &&
      contract.nextAdjustmentAt <= addDaysDemo(today, 30),
  ).length;
}

function createContractDemo(body: UpsertSupplierContractRequest): SupplierContractItem {
  const contract: SupplierContractItem = {
    id: demoId("ctr_demo"),
    supplier: body.supplier,
    category: body.category,
    unitId: body.unitId ?? null,
    unitName: null,
    monthlyValueCents: body.monthlyValueCents,
    startsAt: body.startsAt ?? null,
    endsAt: body.endsAt ?? null,
    autoRenew: body.autoRenew ?? false,
    noticeDays: body.noticeDays ?? 30,
    nextAdjustmentAt: body.nextAdjustmentAt ?? null,
    adjustmentIndex: body.adjustmentIndex ?? null,
    documentUrl: body.documentUrl ?? null,
    status: body.status ?? "active",
  };
  current().finance.contracts = [...current().finance.contracts, contract];
  recalcFinanceSummary();
  return contract;
}

function updateContractDemo(
  id: string,
  body: Partial<UpsertSupplierContractRequest>,
): SupplierContractItem {
  const contract = current().finance.contracts.find((item) => item.id === id);
  if (!contract) throw new Error("Contrato indisponível nesta prévia.");
  Object.assign(contract, body);
  recalcFinanceSummary();
  return contract;
}

function deleteContractDemo(id: string): { ok: true } {
  const contract = current().finance.contracts.find((item) => item.id === id);
  if (!contract) throw new Error("Contrato indisponível nesta prévia.");
  contract.status = "cancelled";
  recalcFinanceSummary();
  return { ok: true };
}

function createRenegotiationDemo(body: CreateRenegotiationRequest): RenegotiationRecord {
  return {
    id: demoId("ren_demo"),
    studentId: body.studentId,
    originalAmountCents: body.originalAmountCents,
    agreedAmountCents: body.agreedAmountCents,
    installments: body.installments,
    firstDueDate: body.firstDueDate,
    status: "active",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

function createCheckoutDemo(body: CreateCheckoutRequest): CreateCheckoutResponse {
  const billing = current().billing;
  billing.status = "mock";
  billing.provider = "mock";
  billing.mock = true;
  billing.customerId = `mock_cus_${billing.orgId}`;
  billing.subscriptionId = `mock_sub_${billing.orgId}`;
  billing.checkoutUrl = `${window.location.origin}${window.location.pathname}#/app/ajustes?billing=mock`;
  return {
    provider: "mock",
    mock: true,
    checkoutUrl: billing.checkoutUrl,
    customerId: billing.customerId,
    subscriptionId: billing.subscriptionId,
    status: "mock",
  };
}

export async function staticDemoRequest<T>(
  path: string,
  options: DemoRequestOptions = {},
): Promise<T> {
  await loadData();
  const { pathname, params } = queryOf(path);
  const method = options.method ?? "GET";
  const body = (options.body ?? {}) as Record<string, unknown>;

  /* Autenticação demo ------------------------------------------------ */
  if (pathname === "/auth/orgs") {
    return current().orgs as T;
  }

  if (pathname === "/auth/demo" && method === "POST") {
    const orgId = String(body.orgId ?? "");
    const org = current().orgs.find((item) => item.id === orgId);
    if (!org) throw new Error("Organização indisponível nesta prévia.");
    const session: SessionResponse = { token: `demo:${org.id}`, org, demo: true };
    return session as T;
  }

  /* Painel / fila / alunos ------------------------------------------ */
  if (pathname === "/dashboard") {
    return current().dashboard as T;
  }

  if (pathname === "/risk/queue") {
    const band = params.get("band");
    const search = (params.get("search") ?? "").trim();
    const limit = Number(params.get("limit") ?? 50);
    const items = current()
      .students.items.filter((item) => matchesBand(item, band) && matchesSearch(item, search))
      .slice(0, limit);
    return { items, total: items.length } as T;
  }

  if (pathname === "/students") {
    const page = Math.max(1, Number(params.get("page") ?? 1));
    const pageSize = Math.max(1, Number(params.get("pageSize") ?? 25));
    const filtered = filterStudents(params);
    const start = (page - 1) * pageSize;
    return {
      items: filtered.slice(start, start + pageSize),
      total: filtered.length,
      page,
      pageSize,
    } as T;
  }

  if (pathname.startsWith("/students/")) {
    const id = decodeURIComponent(pathname.slice("/students/".length));
    const detail = current().details[id];
    if (!detail) throw new Error("Ficha indisponível nesta prévia estática.");
    return detail as T;
  }

  /* Ações ------------------------------------------------------------ */
  if (pathname === "/actions" && method === "POST") {
    return createAction(body as unknown as CreateActionRequest) as T;
  }

  if (pathname === "/actions") {
    const days = Number(params.get("days") ?? 30);
    const cutoff = Date.now() - days * 86_400_000;
    return current().actions.filter(
      (action) => new Date(action.createdAt).getTime() >= cutoff,
    ) as T;
  }

  /* Análises --------------------------------------------------------- */
  if (pathname === "/analytics/map") {
    return current().map as T;
  }

  if (pathname === "/analytics/recovery") {
    const days = params.get("days") ?? "30";
    return (current().recovery[days] ?? current().recovery["30"]) as T;
  }

  if (pathname === "/outreach/plan") {
    const band = params.get("band");
    const limit = Math.max(1, Number(params.get("limit") ?? 24));
    const snapshot = band === "high" ? current().outreach.high : current().outreach.all;
    return { ...snapshot, items: snapshot.items.slice(0, limit) } as T;
  }

  if (pathname === "/problems") {
    const horizon = params.get("horizon") ?? "7";
    return (current().problems[horizon] ?? current().problems["7"]) as T;
  }

  /* Pro v2 — treino e reavaliação ------------------------------------ */
  if (pathname === "/training/overview") {
    const status = params.get("status") ?? "all";
    const instructor = (params.get("instructor") ?? "").trim().toLowerCase();
    const items = current().training.items.filter(
      (item) =>
        matchesTrainingStatus(item, status) &&
        (!instructor || (item.instructor ?? "").toLowerCase() === instructor),
    );
    return { ...current().training, items } as T;
  }

  const planByPath = pathname.match(/^\/training\/plans\/([^/]+)$/);
  const planByAlias = pathname.match(/^\/training\/([^/]+)\/plan$/);
  const planStudentId = planByPath?.[1] ?? planByAlias?.[1];
  if (planStudentId && (method === "PUT" || method === "POST")) {
    return updateTrainingPlanDemo(
      decodeURIComponent(planStudentId),
      body as unknown as UpsertTrainingPlanRequest,
    ) as T;
  }

  if (pathname === "/training/assessments" && method === "POST") {
    return createAssessmentDemo(body as unknown as CreateAssessmentRequest) as T;
  }

  /* Financeiro ------------------------------------------------------- */
  if (pathname === "/finance/overview") {
    const status = params.get("status") ?? "all";
    const receivables = current().finance.receivables.filter((item) => {
      if (status === "overdue") return item.status === "late";
      if (status === "due_soon") return item.status === "open";
      if (status === "card_failed") return item.cardStatus === "failed";
      return true;
    });
    return { ...current().finance, receivables } as T;
  }

  if (pathname === "/finance/contracts" && method === "GET") {
    return current().finance.contracts as T;
  }

  if (pathname === "/finance/contracts" && method === "POST") {
    return createContractDemo(body as unknown as UpsertSupplierContractRequest) as T;
  }

  const contractMatch = pathname.match(/^\/finance\/contracts\/([^/]+)$/);
  if (contractMatch?.[1] && method === "PUT") {
    return updateContractDemo(
      decodeURIComponent(contractMatch[1]),
      body as unknown as Partial<UpsertSupplierContractRequest>,
    ) as T;
  }

  if (contractMatch?.[1] && method === "DELETE") {
    return deleteContractDemo(decodeURIComponent(contractMatch[1])) as T;
  }

  if (pathname === "/finance/renegotiations" && method === "POST") {
    return createRenegotiationDemo(body as unknown as CreateRenegotiationRequest) as T;
  }

  /* Cobrança do Farol (mock) ---------------------------------------- */
  if (pathname === "/billing/status") {
    return current().billing as T;
  }

  if (pathname === "/billing/checkout" && method === "POST") {
    return createCheckoutDemo(body as unknown as CreateCheckoutRequest) as T;
  }

  if (pathname === "/billing/events") {
    return current().billingEvents as T;
  }

  /* Configurações ---------------------------------------------------- */
  if (pathname === "/settings" && method === "GET") {
    return current().settings as T;
  }

  if (pathname === "/settings/weights" && method === "PUT") {
    return updateWeightsPatch(body as unknown as UpdateWeightsRequest) as T;
  }

  if (pathname === "/import/preview" && method === "POST") {
    return previewImport(
      String(body.fileName ?? "alunos.csv"),
      String(body.csv ?? ""),
    ) as T;
  }

  if (pathname === "/import/commit" && method === "POST") {
    const preview = previewImport(
      String(body.fileName ?? "alunos.csv"),
      String(body.csv ?? ""),
    );
    const response: ImportCommitResponse = {
      logId: demoId("imp_demo"),
      fileName: preview.fileName,
      rows: preview.totalRows,
      inserted: preview.totalRows,
      updated: 0,
      skipped: 0,
      warnings: preview.warnings,
    };
    return response as T;
  }

  /* E-mail ----------------------------------------------------------- */
  if (pathname === "/emails/settings" && method === "GET") {
    return current().emailSettings as T;
  }

  if (pathname === "/emails/settings" && method === "PUT") {
    return updateEmailSettingsPatch(body as UpdateEmailSettingsRequest) as T;
  }

  if (pathname === "/emails/preview") {
    return current().emailPreview as T;
  }

  if (pathname === "/emails/send" && method === "POST") {
    const preview = current().emailPreview;
    const log = createPreviewLog(preview.subject, current().emailSettings.settings.recipients);
    current().emailLog = [log, ...current().emailLog];
    current().emailSettings.settings.lastSentAt = log.sentAt;
    const response: SendEmailResponse = {
      log,
      preview: true,
      outboxFile: null,
    };
    return response as T;
  }

  if (pathname === "/emails/log") {
    const limit = Math.max(1, Number(params.get("limit") ?? 20));
    return current().emailLog.slice(0, limit) as T;
  }

  if (pathname === "/health") {
    return {
      status: "ok",
      version: "preview",
      organizations: current().orgs.length,
      students: current().org.students,
      snapshotDate: current().dashboard.snapshotDate,
    } as T;
  }

  throw new Error(`Rota não disponível na prévia estática: ${pathname}`);
}

/** Exposto para a UI mostrar a data do snapshot. */
export async function staticDemoMeta(): Promise<Pick<StaticDemoData, "generatedAt" | "org">> {
  const data = await loadData();
  return { generatedAt: data.generatedAt, org: data.org };
}
