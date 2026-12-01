import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import type {
  ImportCommitResponse,
  ImportPreviewRequest,
  ImportPreviewResponse,
} from "../../../shared/contracts.js";
import { getDb, inTransaction } from "../db/client.js";
import {
  asyncHandler,
  parseBody,
  requireOrgId,
  unprocessable,
} from "../lib/http.js";
import { nowISO, parseDateInput, parseMoneyToCents, todayISO } from "../lib/format.js";
import { recomputeAll } from "../services/scoring.js";

const router = Router();

const importBody = z.object({
  fileName: z.string().min(1).max(200),
  csv: z.string().min(1).max(12_000_000),
});

const MAX_IMPORT_ROWS = Number(process.env.MAX_IMPORT_ROWS ?? 20_000);

type FieldKey =
  | "name"
  | "email"
  | "phone"
  | "planName"
  | "planValue"
  | "joinedAt"
  | "lastVisitAt";

const FIELD_KEYS: FieldKey[] = [
  "name",
  "email",
  "phone",
  "planName",
  "planValue",
  "joinedAt",
  "lastVisitAt",
];

const ALIASES: Record<FieldKey, string[]> = {
  name: ["nome", "aluno", "cliente", "name"],
  email: ["email", "e mail", "mail"],
  phone: ["telefone", "celular", "fone", "whatsapp", "phone"],
  planName: ["plano", "modalidade", "turma", "plano nome"],
  planValue: ["valor", "mensalidade", "preco", "ticket"],
  joinedAt: ["entrada", "matricula", "desde", "inicio"],
  lastVisitAt: ["ultimo acesso", "ultima visita", "ultima presenca"],
};

interface ParsedCsv {
  headers: string[];
  rows: string[][];
}

function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function firstLogicalLine(text: string): string {
  let inQuotes = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '"') inQuotes = !inQuotes;
    if (char === "\n" && !inQuotes) return text.slice(0, index);
  }
  return text;
}

function detectDelimiter(text: string): "," | ";" {
  const header = firstLogicalLine(text);
  let commas = 0;
  let semicolons = 0;
  let inQuotes = false;

  for (const char of header) {
    if (char === '"') inQuotes = !inQuotes;
    else if (!inQuotes && char === ",") commas += 1;
    else if (!inQuotes && char === ";") semicolons += 1;
  }

  return semicolons > commas ? ";" : ",";
}

/** Parser CSV caseiro: aspas, aspas escapadas ("") e CRLF/LF. */
function parseCsv(input: string): ParsedCsv {
  const text = stripBom(input).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const delimiter = detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  const pushField = (): void => {
    row.push(field.trim());
    field = "";
  };
  const pushRow = (): void => {
    pushField();
    if (row.some((value) => value.length > 0)) rows.push(row);
    row = [];
  };

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index] as string;

    if (inQuotes) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
    } else if (char === delimiter) {
      pushField();
    } else if (char === "\n") {
      pushRow();
    } else {
      field += char;
    }
  }

  if (field.length > 0 || row.length > 0) pushRow();

  const headers = rows.shift() ?? [];
  return { headers, rows };
}

function normalizeHeader(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[\s_-]+/g, " ")
    .trim();
}

interface MappingResult {
  mapping: Record<FieldKey, string | null>;
  indexes: Record<FieldKey, number>;
}

function detectMapping(headers: string[]): MappingResult {
  const normalized = headers.map(normalizeHeader);
  const mapping = {} as Record<FieldKey, string | null>;
  const indexes = {} as Record<FieldKey, number>;

  for (const key of FIELD_KEYS) {
    const aliasList = ALIASES[key];
    const index = normalized.findIndex((header) => aliasList.includes(header));
    mapping[key] = index >= 0 ? headers[index] ?? null : null;
    indexes[key] = index;
  }

  return { mapping, indexes };
}

interface Analysis {
  headers: string[];
  rows: string[][];
  mapping: MappingResult["mapping"];
  indexes: MappingResult["indexes"];
  warnings: string[];
  canCommit: boolean;
}

function analyze(csv: string): Analysis {
  const parsed = parseCsv(csv);
  if (parsed.rows.length > MAX_IMPORT_ROWS) {
    throw unprocessable(
      `O arquivo tem ${parsed.rows.length} linhas; o limite é ${MAX_IMPORT_ROWS}. Divida o CSV em partes.`,
    );
  }
  const { mapping, indexes } = detectMapping(parsed.headers);
  const warnings: string[] = [];

  if (parsed.headers.length === 0) warnings.push("Arquivo vazio ou sem cabeçalho.");
  if (parsed.rows.length === 0) warnings.push("Nenhuma linha de dados encontrada.");
  if (!mapping.name) warnings.push("Coluna de nome não encontrada.");
  if (!mapping.email) warnings.push("Coluna de e-mail não encontrada.");
  if (!mapping.planValue) warnings.push("Coluna de valor não encontrada; usaremos valor padrão.");
  if (!mapping.joinedAt) warnings.push("Coluna de entrada não encontrada; usaremos a data de hoje.");

  let missing = 0;
  let badDates = 0;
  let badValues = 0;
  const seenEmails = new Set<string>();
  let duplicates = 0;

  for (const row of parsed.rows) {
    const name = mapping.name ? row[indexes.name]?.trim() ?? "" : "";
    const email = mapping.email ? row[indexes.email]?.trim().toLowerCase() ?? "" : "";
    if (!name || !email) missing += 1;
    if (email) {
      if (seenEmails.has(email)) duplicates += 1;
      seenEmails.add(email);
    }
    if (mapping.joinedAt) {
      const value = row[indexes.joinedAt]?.trim() ?? "";
      if (value && !parseDateInput(value)) badDates += 1;
    }
    if (mapping.lastVisitAt) {
      const value = row[indexes.lastVisitAt]?.trim() ?? "";
      if (value && !parseDateInput(value)) badDates += 1;
    }
    if (mapping.planValue) {
      const value = row[indexes.planValue]?.trim() ?? "";
      if (value && parseMoneyToCents(value) === null) badValues += 1;
    }
  }

  if (missing > 0) warnings.push(`${missing} linha(s) sem nome ou e-mail serão ignoradas.`);
  if (badDates > 0) warnings.push(`${badDates} data(s) em formato não reconhecido serão ignoradas.`);
  if (badValues > 0) warnings.push(`${badValues} valor(es) em formato não reconhecido usarão valor padrão.`);
  if (duplicates > 0) warnings.push(`${duplicates} e-mail(s) duplicado(s) no arquivo; a última linha prevalece.`);

  return {
    headers: parsed.headers,
    rows: parsed.rows,
    mapping,
    indexes,
    warnings,
    canCommit: Boolean(mapping.name && mapping.email) && parsed.rows.length > 0,
  };
}

function sampleRows(analysis: Analysis, limit = 5): Record<string, string>[] {
  return analysis.rows.slice(0, limit).map((row) => {
    const sample: Record<string, string> = {};
    for (const key of FIELD_KEYS) {
      const index = analysis.indexes[key];
      sample[key] = index >= 0 ? row[index]?.trim() ?? "" : "";
    }
    return sample;
  });
}

function buildPreview(fileName: string, analysis: Analysis): ImportPreviewResponse {
  return {
    fileName,
    detectedColumns: analysis.headers,
    mapping: analysis.mapping,
    totalRows: analysis.rows.length,
    sample: sampleRows(analysis),
    warnings: analysis.warnings,
    canCommit: analysis.canCommit,
  };
}

router.post(
  "/import/preview",
  asyncHandler(async (req, res) => {
    requireOrgId(req);
    const body = parseBody(importBody, req.body) as ImportPreviewRequest;
    const analysis = analyze(body.csv);
    res.json(buildPreview(body.fileName, analysis));
  }),
);

interface CommitCounters {
  inserted: number;
  updated: number;
  skipped: number;
}

router.post(
  "/import/commit",
  asyncHandler(async (req, res) => {
    const orgId = requireOrgId(req);
    const body = parseBody(importBody, req.body) as ImportPreviewRequest;
    const analysis = analyze(body.csv);

    if (!analysis.canCommit) {
      throw unprocessable("CSV inválido para importação", analysis.warnings);
    }

    const db = getDb();
    const unit = db
      .prepare("SELECT id FROM units WHERE org_id = ? ORDER BY name ASC LIMIT 1")
      .get(orgId) as unknown as { id: string } | undefined;
    if (!unit) throw unprocessable("A organização não possui unidade cadastrada");

    const defaultClass = db
      .prepare("SELECT id FROM classes WHERE org_id = ? ORDER BY name ASC LIMIT 1")
      .get(orgId) as unknown as { id: string } | undefined;

    const warnings = [...analysis.warnings];
    const counters: CommitCounters = { inserted: 0, updated: 0, skipped: 0 };
    const logId = `imp_${randomUUID()}`;
    const createdAt = nowISO();

    inTransaction(() => {
      const findStudent = db.prepare(
        "SELECT id FROM students WHERE org_id = ? AND LOWER(email) = LOWER(?) LIMIT 1",
      );
      const insertStudent = db.prepare(
        `INSERT INTO students
           (id, org_id, unit_id, name, email, phone, plan_name, plan_value_cents, joined_at, status, cancelled_at, cancel_reason)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', NULL, NULL)`,
      );
      const updateStudent = db.prepare(
        `UPDATE students SET
           name = ?,
           phone = COALESCE(NULLIF(?, ''), phone),
           plan_name = COALESCE(NULLIF(?, ''), plan_name),
           plan_value_cents = COALESCE(?, plan_value_cents),
           joined_at = COALESCE(?, joined_at)
         WHERE id = ?`,
      );
      const attendanceExists = db.prepare(
        "SELECT 1 AS hit FROM attendance WHERE student_id = ? AND date = ? LIMIT 1",
      );
      const insertAttendance = db.prepare(
        "INSERT INTO attendance (id, student_id, class_id, date, present) VALUES (?, ?, ?, ?, 1)",
      );

      analysis.rows.forEach((row, rowIndex) => {
        const name = analysis.mapping.name ? row[analysis.indexes.name]?.trim() ?? "" : "";
        const email = analysis.mapping.email ? row[analysis.indexes.email]?.trim() ?? "" : "";
        const phone = analysis.mapping.phone ? row[analysis.indexes.phone]?.trim() ?? "" : "";
        const planName = analysis.mapping.planName ? row[analysis.indexes.planName]?.trim() ?? "" : "";
        const planValueRaw = analysis.mapping.planValue
          ? row[analysis.indexes.planValue]?.trim() ?? ""
          : "";
        const joinedRaw = analysis.mapping.joinedAt
          ? row[analysis.indexes.joinedAt]?.trim() ?? ""
          : "";
        const lastVisitRaw = analysis.mapping.lastVisitAt
          ? row[analysis.indexes.lastVisitAt]?.trim() ?? ""
          : "";

        if (!name || !email) {
          counters.skipped += 1;
          if (warnings.length < 50) {
            warnings.push(`Linha ${rowIndex + 2}: nome ou e-mail ausente; linha ignorada.`);
          }
          return;
        }

        const planValueCents = planValueRaw ? parseMoneyToCents(planValueRaw) : null;
        const joinedAt = joinedRaw ? parseDateInput(joinedRaw) : null;
        const lastVisitAt = lastVisitRaw ? parseDateInput(lastVisitRaw) : null;

        const existing = findStudent.get(orgId, email) as unknown as { id: string } | undefined;
        let studentId: string;

        if (existing) {
          studentId = existing.id;
          updateStudent.run(name, phone, planName, planValueCents, joinedAt, studentId);
          counters.updated += 1;
        } else {
          studentId = `stu_imp_${randomUUID()}`;
          insertStudent.run(
            studentId,
            orgId,
            unit.id,
            name,
            email,
            phone,
            planName || "Importado",
            planValueCents ?? 0,
            joinedAt ?? todayISO(),
          );
          counters.inserted += 1;
        }

        if (lastVisitAt && !attendanceExists.get(studentId, lastVisitAt)) {
          insertAttendance.run(
            `att_imp_${randomUUID()}`,
            studentId,
            defaultClass?.id ?? null,
            lastVisitAt,
          );
        }
      });

      db.prepare(
        `INSERT INTO imports
           (id, org_id, file_name, rows, inserted, updated, skipped, warnings_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        logId,
        orgId,
        body.fileName,
        analysis.rows.length,
        counters.inserted,
        counters.updated,
        counters.skipped,
        JSON.stringify(warnings.slice(0, 50)),
        createdAt,
      );
    });

    recomputeAll(orgId);

    const response: ImportCommitResponse = {
      logId,
      fileName: body.fileName,
      rows: analysis.rows.length,
      inserted: counters.inserted,
      updated: counters.updated,
      skipped: counters.skipped,
      warnings: warnings.slice(0, 50),
    };
    res.json(response);
  }),
);

export default router;
