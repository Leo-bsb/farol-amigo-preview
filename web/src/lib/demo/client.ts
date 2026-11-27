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
  CreateActionRequest,
  CreateActionResponse,
  DashboardResponse,
  EmailLogEntry,
  EmailPreviewResponse,
  EmailSettingsResponse,
  ImportCommitResponse,
  ImportPreviewResponse,
  MapResponse,
  OrgSummary,
  OutreachPlanResponse,
  ProblemCenterResponse,
  QueueItem,
  RecoveryResponse,
  SendEmailResponse,
  SessionResponse,
  SettingsResponse,
  StudentDetail,
  UpdateEmailSettingsRequest,
  UpdateWeightsRequest,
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
  students: { items: QueueItem[]; total: number };
  details: Record<string, StudentDetail>;
  settings: SettingsResponse;
  emailSettings: EmailSettingsResponse;
  emailPreview: EmailPreviewResponse;
  emailLog: EmailLogEntry[];
  actions: ActionRecord[];
}

interface DemoRequestOptions {
  method?: "GET" | "POST" | "PUT";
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
