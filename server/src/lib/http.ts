import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { ZodType } from "zod";
import { getDb } from "../db/client.js";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      orgId?: string;
    }
  }
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(status: number, code: string, message: string, details: unknown = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function badRequest(message: string, details: unknown = null): ApiError {
  return new ApiError(400, "bad_request", message, details);
}

export function unauthorized(message = "Token ausente ou inválido"): ApiError {
  return new ApiError(401, "unauthorized", message);
}

export function notFound(message: string): ApiError {
  return new ApiError(404, "not_found", message);
}

export function unprocessable(message: string, details: unknown = null): ApiError {
  return new ApiError(422, "unprocessable", message, details);
}

/** Express 4 não captura rejeições de handlers async; este wrapper captura. */
export function asyncHandler(
  handler: (req: Request, res: Response, next: NextFunction) => unknown,
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

export function queryString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function queryInt(value: unknown, fallback: number, min = 1, max = 500): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(parsed)));
}

export function parseBody<T>(schema: ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw badRequest("Corpo da requisição inválido", parsed.error.flatten());
  }
  return parsed.data;
}

/** Retorna o org_id injetado pelo middleware de autenticação. */
export function requireOrgId(req: Request): string {
  if (!req.orgId) throw unauthorized();
  return req.orgId;
}

/**
 * Auth de demonstração: `Authorization: Bearer demo:<orgId>`.
 * O orgId é validado contra a tabela organizations — nunca vem do corpo.
 */
export function demoAuth(req: Request, _res: Response, next: NextFunction): void {
  const header = req.header("authorization") ?? "";
  const match = header.match(/^Bearer\s+demo:([a-z0-9-]+)$/i);
  if (!match) {
    next(unauthorized());
    return;
  }

  const orgId = match[1];
  const row = getDb()
    .prepare("SELECT id FROM organizations WHERE id = ?")
    .get(orgId) as { id: string } | undefined;

  if (!row) {
    next(unauthorized("Organização desconhecida"));
    return;
  }

  req.orgId = row.id;
  next();
}
