import type {
  ActionRecord,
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
  Problem,
  ProblemCenterResponse,
  ProblemDomain,
  QueueItem,
  RecoveryResponse,
  RenegotiationRecord,
  RiskBand,
  SendEmailResponse,
  SessionResponse,
  SettingsResponse,
  StudentDetail,
  SupplierContractItem,
  TrainingOverviewResponse,
  TrainingStudent,
  UpdateEmailSettingsRequest,
  UpdateProblemStateRequest,
  UpdateWeightsRequest,
  UpsertSupplierContractRequest,
  UpsertTrainingPlanRequest,
} from "@shared/contracts";
import { clearSession, getToken, notifyUnauthorized } from "@/lib/session";

/**
 * Em produção o front pode viver no Cloudflare Pages e a API em outro host.
 * `VITE_API_BASE_URL` é a origem da API (ex.: https://farol-api.onrender.com).
 * Sem a variável, usa o proxy/local `/api`.
 */
const API_ORIGIN = (import.meta.env.VITE_API_BASE_URL ?? "").trim().replace(/\/+$/, "");
const BASE = API_ORIGIN ? `${API_ORIGIN}/api` : "/api";

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(message: string, status: number, code = "error", details: unknown = null) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function isApiError(error: unknown): error is ApiClientError {
  return error instanceof ApiClientError;
}

export function errorMessage(error: unknown): string {
  if (isApiError(error)) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return "Algo não saiu como esperado.";
}

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: unknown;
  /** Rotas públicas não exigem Authorization. */
  public?: boolean;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  if (import.meta.env.VITE_STATIC_DEMO === "1") {
    const { staticDemoRequest } = await import("@/lib/demo/client");
    return staticDemoRequest<T>(path, {
      method: options.method,
      body: options.body,
      public: options.public,
    });
  }

  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";

  const token = getToken();
  if (!options.public && token) headers.Authorization = `Bearer ${token}`;

  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiClientError(
      "Não foi possível falar com o servidor. Verifique se a API está no ar.",
      0,
      "network",
    );
  }

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text) as unknown;
    } catch {
      payload = null;
    }
  }

  if (response.status === 401) {
    clearSession();
    notifyUnauthorized();
    throw new ApiClientError(
      "Sua sessão expirou. Escolha uma demonstração para entrar de novo.",
      401,
      "unauthorized",
    );
  }

  if (!response.ok) {
    const error = payload as { error?: string; message?: string; details?: unknown } | null;
    throw new ApiClientError(
      error?.message ?? "Não foi possível concluir a operação.",
      response.status,
      error?.error ?? "error",
      error?.details ?? null,
    );
  }

  return payload as T;
}

function query<T extends object>(params: T): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params) as [string, unknown][]) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

/* ------------------------------------------------------------------ */
/* Sessão                                                              */
/* ------------------------------------------------------------------ */

export function listOrgs(): Promise<OrgSummary[]> {
  return request<OrgSummary[]>("/auth/orgs", { public: true });
}

export function signIn(orgId: string): Promise<SessionResponse> {
  return request<SessionResponse>("/auth/demo", {
    method: "POST",
    public: true,
    body: { orgId },
  });
}

/* ------------------------------------------------------------------ */
/* Painel, fila e alunos                                               */
/* ------------------------------------------------------------------ */

export function getDashboard(): Promise<DashboardResponse> {
  return request<DashboardResponse>("/dashboard");
}

export interface QueueParams {
  band?: RiskBand;
  search?: string;
  limit?: number;
}

export function getQueue(params: QueueParams = {}): Promise<{ items: QueueItem[]; total: number }> {
  return request<{ items: QueueItem[]; total: number }>(`/risk/queue${query(params)}`);
}

export interface StudentListParams {
  search?: string;
  band?: RiskBand;
  unitId?: string;
  page?: number;
  pageSize?: number;
}

export function listStudents(
  params: StudentListParams = {},
): Promise<{ items: QueueItem[]; total: number; page: number; pageSize: number }> {
  return request<{ items: QueueItem[]; total: number; page: number; pageSize: number }>(
    `/students${query(params)}`,
  );
}

export function getStudent(id: string): Promise<StudentDetail> {
  return request<StudentDetail>(`/students/${encodeURIComponent(id)}`);
}

/* ------------------------------------------------------------------ */
/* Ações                                                               */
/* ------------------------------------------------------------------ */

export function createAction(body: CreateActionRequest): Promise<CreateActionResponse> {
  return request<CreateActionResponse>("/actions", { method: "POST", body });
}

export function listActions(days = 30): Promise<ActionRecord[]> {
  return request<ActionRecord[]>(`/actions${query({ days })}`);
}

/* ------------------------------------------------------------------ */
/* Análises                                                            */
/* ------------------------------------------------------------------ */

export function getMap(): Promise<MapResponse> {
  return request<MapResponse>("/analytics/map");
}

export function getRecovery(days = 30): Promise<RecoveryResponse> {
  return request<RecoveryResponse>(`/analytics/recovery${query({ days })}`);
}

/* ------------------------------------------------------------------ */
/* Abordagem                                                           */
/* ------------------------------------------------------------------ */

export interface OutreachParams {
  band?: RiskBand;
  limit?: number;
}

export function getOutreachPlan(params: OutreachParams = {}): Promise<OutreachPlanResponse> {
  return request<OutreachPlanResponse>(`/outreach/plan${query(params)}`);
}

/* ------------------------------------------------------------------ */
/* Centro de problemas                                                 */
/* ------------------------------------------------------------------ */

export function getProblems(
  horizon = 7,
  domain?: ProblemDomain,
): Promise<ProblemCenterResponse> {
  return request<ProblemCenterResponse>(`/problems${query({ horizon, domain })}`);
}

export function updateProblemState(
  id: string,
  body: UpdateProblemStateRequest,
): Promise<Problem> {
  return request<Problem>(`/problems/${encodeURIComponent(id)}/state`, {
    method: "POST",
    body,
  });
}

/* ------------------------------------------------------------------ */
/* Configurações e importação                                          */
/* ------------------------------------------------------------------ */

export function getSettings(): Promise<SettingsResponse> {
  return request<SettingsResponse>("/settings");
}

export function updateWeights(body: UpdateWeightsRequest): Promise<SettingsResponse> {
  return request<SettingsResponse>("/settings/weights", { method: "PUT", body });
}

export function previewImport(fileName: string, csv: string): Promise<ImportPreviewResponse> {
  return request<ImportPreviewResponse>("/import/preview", {
    method: "POST",
    body: { fileName, csv },
  });
}

export function commitImport(fileName: string, csv: string): Promise<ImportCommitResponse> {
  return request<ImportCommitResponse>("/import/commit", {
    method: "POST",
    body: { fileName, csv },
  });
}

/* ------------------------------------------------------------------ */
/* E-mail de segunda                                                   */
/* ------------------------------------------------------------------ */

export function getEmailSettings(): Promise<EmailSettingsResponse> {
  return request<EmailSettingsResponse>("/emails/settings");
}

export function updateEmailSettings(
  body: UpdateEmailSettingsRequest,
): Promise<EmailSettingsResponse> {
  return request<EmailSettingsResponse>("/emails/settings", { method: "PUT", body });
}

export function getEmailPreview(): Promise<EmailPreviewResponse> {
  return request<EmailPreviewResponse>("/emails/preview");
}

export function sendEmail(dryRun?: boolean): Promise<SendEmailResponse> {
  return request<SendEmailResponse>("/emails/send", {
    method: "POST",
    body: dryRun === undefined ? {} : { dryRun },
  });
}

export function getEmailLog(limit = 20): Promise<EmailLogEntry[]> {
  return request<EmailLogEntry[]>(`/emails/log${query({ limit })}`);
}

/* ------------------------------------------------------------------ */
/* Pro v2 — treino e reavaliação                                       */
/* ------------------------------------------------------------------ */

export interface TrainingOverviewParams {
  status?: string;
  instructor?: string;
}

export function getTrainingOverview(
  params: TrainingOverviewParams = {},
): Promise<TrainingOverviewResponse> {
  return request<TrainingOverviewResponse>(`/training/overview${query(params)}`);
}

export function upsertTrainingPlan(
  studentId: string,
  body: UpsertTrainingPlanRequest,
): Promise<TrainingStudent> {
  return request<TrainingStudent>(`/training/${encodeURIComponent(studentId)}/plan`, {
    method: "PUT",
    body,
  });
}

export function createAssessment(
  body: CreateAssessmentRequest,
): Promise<CreateAssessmentResponse> {
  return request<CreateAssessmentResponse>("/training/assessments", {
    method: "POST",
    body,
  });
}

/* ------------------------------------------------------------------ */
/* Financeiro — recebíveis e contratos                                 */
/* ------------------------------------------------------------------ */

export function getFinanceOverview(status?: string): Promise<FinanceOverviewResponse> {
  return request<FinanceOverviewResponse>(`/finance/overview${query({ status })}`);
}

export function listContracts(): Promise<SupplierContractItem[]> {
  return request<SupplierContractItem[]>("/finance/contracts");
}

export function createContract(
  body: UpsertSupplierContractRequest,
): Promise<SupplierContractItem> {
  return request<SupplierContractItem>("/finance/contracts", { method: "POST", body });
}

export function updateContract(
  id: string,
  body: Partial<UpsertSupplierContractRequest>,
): Promise<SupplierContractItem> {
  return request<SupplierContractItem>(`/finance/contracts/${encodeURIComponent(id)}`, {
    method: "PUT",
    body,
  });
}

export function deleteContract(id: string): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(`/finance/contracts/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export function createRenegotiation(
  body: CreateRenegotiationRequest,
): Promise<RenegotiationRecord> {
  return request<RenegotiationRecord>("/finance/renegotiations", { method: "POST", body });
}

/* ------------------------------------------------------------------ */
/* Cobrança do Farol — Asaas (mock quando não configurado)             */
/* ------------------------------------------------------------------ */

export function getBillingStatus(): Promise<BillingStatusResponse> {
  return request<BillingStatusResponse>("/billing/status");
}

export function createBillingCheckout(
  body: CreateCheckoutRequest = {},
): Promise<CreateCheckoutResponse> {
  return request<CreateCheckoutResponse>("/billing/checkout", { method: "POST", body });
}

export function listBillingEvents(): Promise<BillingEvent[]> {
  return request<BillingEvent[]>("/billing/events");
}
