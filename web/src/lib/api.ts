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
  RiskBand,
  SendEmailResponse,
  SessionResponse,
  SettingsResponse,
  StudentDetail,
  UpdateEmailSettingsRequest,
  UpdateWeightsRequest,
} from "@shared/contracts";
import { clearSession, getToken, notifyUnauthorized } from "@/lib/session";

const BASE = "/api";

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
  method?: "GET" | "POST" | "PUT";
  body?: unknown;
  /** Rotas públicas não exigem Authorization. */
  public?: boolean;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  if (import.meta.env.VITE_STATIC_DEMO === "1") {
    const { staticDemoRequest } = await import("@/lib/demo/client");
    return staticDemoRequest<T>(path, options);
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

export function getProblems(horizon = 7): Promise<ProblemCenterResponse> {
  return request<ProblemCenterResponse>(`/problems${query({ horizon })}`);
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
