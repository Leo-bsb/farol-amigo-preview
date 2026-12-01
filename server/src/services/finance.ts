import { randomUUID } from "node:crypto";
import type {
  CreateRenegotiationRequest,
  FinanceOverviewResponse,
  ReceivableItem,
  RenegotiationRecord,
  SupplierContractItem,
  UpsertSupplierContractRequest,
} from "../../../shared/contracts.js";
import { getDb } from "../db/client.js";
import { addDays, diffDays, nowISO, todayISO } from "../lib/format.js";
import { notFound, unprocessable } from "../lib/http.js";
import { getOrgSummary } from "./analytics.js";

export type FinanceStatusFilter = "all" | "overdue" | "due_soon" | "card_failed";

export interface FinanceOverviewOptions {
  status?: FinanceStatusFilter;
}

interface ReceivableRow {
  student_id: string;
  student_name: string;
  unit_name: string;
  phone: string;
  due_date: string;
  amount_cents: number;
  payment_count: number;
  card_status: string | null;
  card_expiry: string | null;
  contract_ends_at: string | null;
  attempts: number | null;
  last_attempt_at: string | null;
  failed_attempts: number | null;
}

interface ContractRow {
  id: string;
  unit_id: string | null;
  unit_name: string | null;
  supplier: string;
  category: string;
  monthly_value_cents: number;
  started_at: string | null;
  ends_at: string | null;
  auto_renew: number;
  notice_days: number;
  next_adjustment_at: string | null;
  adjustment_index: string | null;
  document_url: string | null;
  status: "active" | "expiring" | "cancelled" | "expired";
}

interface RenegotiationRow {
  id: string;
  student_id: string;
  original_amount_cents: number;
  agreed_amount_cents: number;
  installments: number;
  first_due_date: string;
  status: "active" | "broken" | "completed";
  created_at: string;
  updated_at: string;
}

function contractItem(row: ContractRow): SupplierContractItem {
  return {
    id: row.id,
    supplier: row.supplier,
    category: row.category,
    unitId: row.unit_id,
    unitName: row.unit_name,
    monthlyValueCents: Number(row.monthly_value_cents),
    startsAt: row.started_at,
    endsAt: row.ends_at,
    autoRenew: row.auto_renew === 1,
    noticeDays: Number(row.notice_days),
    nextAdjustmentAt: row.next_adjustment_at,
    adjustmentIndex: row.adjustment_index,
    documentUrl: row.document_url,
    status: row.status,
  };
}

function loadContracts(orgId: string): SupplierContractItem[] {
  const rows = getDb()
    .prepare(
      `SELECT c.id, c.unit_id, u.name AS unit_name, c.supplier, c.category,
              c.monthly_value_cents, c.started_at, c.ends_at, c.auto_renew,
              c.notice_days, c.next_adjustment_at, c.adjustment_index,
              c.document_url, c.status
         FROM supplier_contracts c
         LEFT JOIN units u ON u.id = c.unit_id
        WHERE c.org_id = ?
        ORDER BY CASE WHEN c.ends_at IS NULL THEN 1 ELSE 0 END,
                 c.ends_at ASC, c.supplier ASC`,
    )
    .all(orgId) as unknown as ContractRow[];
  return rows.map(contractItem);
}

export function listContracts(orgId: string): SupplierContractItem[] {
  return loadContracts(orgId);
}

function loadReceivables(orgId: string, reference: string): ReceivableItem[] {
  const since = addDays(reference, -30);
  const rows = getDb()
    .prepare(
      `SELECT s.id AS student_id,
              s.name AS student_name,
              u.name AS unit_name,
              s.phone,
              MIN(p.due_date) AS due_date,
              COALESCE(SUM(p.amount_cents), 0) AS amount_cents,
              COUNT(*) AS payment_count,
              (SELECT sc.card_status
                 FROM student_contracts sc
                WHERE sc.student_id = s.id AND sc.status = 'active'
                ORDER BY sc.started_at DESC, sc.id DESC
                LIMIT 1) AS card_status,
              (SELECT sc.card_expiry
                 FROM student_contracts sc
                WHERE sc.student_id = s.id AND sc.status = 'active'
                ORDER BY sc.started_at DESC, sc.id DESC
                LIMIT 1) AS card_expiry,
              (SELECT sc.ends_at
                 FROM student_contracts sc
                WHERE sc.student_id = s.id AND sc.status = 'active'
                ORDER BY sc.started_at DESC, sc.id DESC
                LIMIT 1) AS contract_ends_at,
              (SELECT COUNT(*)
                 FROM payment_attempts pa
                 JOIN payments pp ON pp.id = pa.payment_id
                WHERE pp.student_id = s.id AND pa.org_id = ?) AS attempts,
              (SELECT MAX(pa.attempted_at)
                 FROM payment_attempts pa
                 JOIN payments pp ON pp.id = pa.payment_id
                WHERE pp.student_id = s.id AND pa.org_id = ?) AS last_attempt_at,
              (SELECT COUNT(*)
                 FROM payment_attempts pa
                 JOIN payments pp ON pp.id = pa.payment_id
                WHERE pp.student_id = s.id AND pa.org_id = ?
                  AND pa.attempted_at >= ? AND pa.result = 'failed') AS failed_attempts
         FROM students s
         JOIN units u ON u.id = s.unit_id
         JOIN payments p ON p.student_id = s.id
        WHERE s.org_id = ? AND s.status = 'active'
          AND p.paid_at IS NULL AND p.due_date <= ?
        GROUP BY s.id`,
    )
    .all(
      orgId,
      orgId,
      orgId,
      since,
      orgId,
      addDays(reference, 7),
    ) as unknown as ReceivableRow[];

  return rows.map((row) => {
    const dueDate = row.due_date;
    const late = dueDate < reference;
    const cardExpiry = row.card_expiry;
    const failed =
      Number(row.failed_attempts ?? 0) > 0 || row.card_status === "failed";

    let cardStatus: ReceivableItem["cardStatus"] = "unknown";
    if (failed) {
      cardStatus = "failed";
    } else if (
      cardExpiry &&
      cardExpiry >= reference &&
      cardExpiry <= addDays(reference, 30)
    ) {
      cardStatus = "expiring";
    } else if (row.card_status === "active") {
      cardStatus = "active";
    }

    return {
      studentId: row.student_id,
      studentName: row.student_name,
      unitName: row.unit_name,
      phone: row.phone,
      dueDate,
      amountCents: Number(row.amount_cents),
      status: late ? "late" : "open",
      daysOverdue: late ? Math.max(0, diffDays(dueDate, reference)) : 0,
      cardStatus,
      attempts: Number(row.attempts ?? 0),
      lastAttemptAt: row.last_attempt_at,
      contractEndsAt: row.contract_ends_at,
    };
  });
}

function matchesStatus(item: ReceivableItem, status: FinanceStatusFilter): boolean {
  switch (status) {
    case "all":
      return true;
    case "overdue":
      return item.status === "late";
    case "due_soon":
      return item.status === "open";
    case "card_failed":
      return item.cardStatus === "failed";
    default:
      return true;
  }
}

export function getFinanceOverview(
  orgId: string,
  options: FinanceOverviewOptions = {},
): FinanceOverviewResponse {
  const reference = todayISO();
  const allReceivables = loadReceivables(orgId, reference);
  const contracts = loadContracts(orgId);

  const overdue = allReceivables.filter((item) => item.status === "late");
  const dueSoon = allReceivables.filter((item) => item.status === "open");
  const activeContracts = contracts.filter(
    (contract) => contract.status === "active" || contract.status === "expiring",
  );

  const summary = {
    overdueCents: overdue.reduce((sum, item) => sum + item.amountCents, 0),
    overdueStudents: overdue.length,
    cardFailed: allReceivables.filter((item) => item.cardStatus === "failed").length,
    dueSoonCents: dueSoon.reduce((sum, item) => sum + item.amountCents, 0),
    contractsMonthlyCents: activeContracts.reduce(
      (sum, contract) => sum + contract.monthlyValueCents,
      0,
    ),
    contractsRenewing: contracts.filter(
      (contract) =>
        contract.status !== "cancelled" &&
        contract.autoRenew &&
        contract.endsAt !== null &&
        contract.endsAt <= addDays(reference, 30),
    ).length,
    contractsAdjusting: contracts.filter(
      (contract) =>
        contract.status !== "cancelled" &&
        contract.nextAdjustmentAt !== null &&
        contract.nextAdjustmentAt <= addDays(reference, 30),
    ).length,
  };

  const receivables = allReceivables
    .filter((item) => matchesStatus(item, options.status ?? "all"))
    .sort(
      (a, b) =>
        b.daysOverdue - a.daysOverdue || b.amountCents - a.amountCents,
    );

  return {
    org: getOrgSummary(orgId),
    generatedAt: nowISO(),
    summary,
    receivables,
    contracts,
  };
}

function assertUnit(orgId: string, unitId: string | null | undefined): void {
  if (unitId === null || unitId === undefined) return;
  const row = getDb()
    .prepare("SELECT 1 AS ok FROM units WHERE id = ? AND org_id = ?")
    .get(unitId, orgId) as unknown as { ok: number } | undefined;
  if (!row?.ok) throw unprocessable("Unidade não pertence à organização");
}

export function createContract(
  orgId: string,
  body: UpsertSupplierContractRequest,
): SupplierContractItem {
  assertUnit(orgId, body.unitId);
  const id = `ctr_${randomUUID()}`;
  const timestamp = nowISO();

  getDb()
    .prepare(
      `INSERT INTO supplier_contracts
         (id, org_id, unit_id, supplier, category, monthly_value_cents, started_at,
          ends_at, auto_renew, notice_days, next_adjustment_at, adjustment_index,
          document_url, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      orgId,
      body.unitId ?? null,
      body.supplier,
      body.category,
      body.monthlyValueCents,
      body.startsAt ?? null,
      body.endsAt ?? null,
      body.autoRenew ? 1 : 0,
      body.noticeDays ?? 30,
      body.nextAdjustmentAt ?? null,
      body.adjustmentIndex ?? null,
      body.documentUrl ?? null,
      body.status ?? "active",
      timestamp,
      timestamp,
    );

  const item = loadContracts(orgId).find((contract) => contract.id === id);
  if (!item) throw notFound("Contrato não encontrado após criação");
  return item;
}

export function updateContract(
  orgId: string,
  id: string,
  body: Partial<UpsertSupplierContractRequest>,
): SupplierContractItem {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT id, unit_id, supplier, category, monthly_value_cents, started_at,
              ends_at, auto_renew, notice_days, next_adjustment_at, adjustment_index,
              document_url, status
         FROM supplier_contracts
        WHERE id = ? AND org_id = ?`,
    )
    .get(id, orgId) as unknown as Omit<ContractRow, "unit_name"> | undefined;
  if (!row) throw notFound("Contrato não encontrado");

  const unitId = body.unitId !== undefined ? body.unitId : row.unit_id;
  if (body.unitId !== undefined) assertUnit(orgId, body.unitId);

  const supplier = body.supplier ?? row.supplier;
  const category = body.category ?? row.category;
  const monthlyValueCents = body.monthlyValueCents ?? Number(row.monthly_value_cents);
  const startsAt = body.startsAt !== undefined ? body.startsAt : row.started_at;
  const endsAt = body.endsAt !== undefined ? body.endsAt : row.ends_at;
  const autoRenew = body.autoRenew !== undefined ? body.autoRenew : row.auto_renew === 1;
  const noticeDays = body.noticeDays ?? Number(row.notice_days);
  const nextAdjustmentAt =
    body.nextAdjustmentAt !== undefined ? body.nextAdjustmentAt : row.next_adjustment_at;
  const adjustmentIndex =
    body.adjustmentIndex !== undefined ? body.adjustmentIndex : row.adjustment_index;
  const documentUrl = body.documentUrl !== undefined ? body.documentUrl : row.document_url;
  const status = body.status ?? row.status;

  db.prepare(
    `UPDATE supplier_contracts
        SET unit_id = ?, supplier = ?, category = ?, monthly_value_cents = ?,
            started_at = ?, ends_at = ?, auto_renew = ?, notice_days = ?,
            next_adjustment_at = ?, adjustment_index = ?, document_url = ?,
            status = ?, updated_at = ?
      WHERE id = ? AND org_id = ?`,
  ).run(
    unitId,
    supplier,
    category,
    monthlyValueCents,
    startsAt,
    endsAt,
    autoRenew ? 1 : 0,
    noticeDays,
    nextAdjustmentAt,
    adjustmentIndex,
    documentUrl,
    status,
    nowISO(),
    id,
    orgId,
  );

  const item = loadContracts(orgId).find((contract) => contract.id === id);
  if (!item) throw notFound("Contrato não encontrado após atualização");
  return item;
}

export function deleteContract(orgId: string, id: string): { ok: true } {
  const db = getDb();
  const row = db
    .prepare("SELECT id FROM supplier_contracts WHERE id = ? AND org_id = ?")
    .get(id, orgId) as unknown as { id: string } | undefined;
  if (!row) throw notFound("Contrato não encontrado");

  db.prepare(
    "UPDATE supplier_contracts SET status = 'cancelled', updated_at = ? WHERE id = ? AND org_id = ?",
  ).run(nowISO(), id, orgId);

  return { ok: true };
}

export function createRenegotiation(
  orgId: string,
  body: CreateRenegotiationRequest,
): RenegotiationRecord {
  const db = getDb();
  const student = db
    .prepare("SELECT id FROM students WHERE id = ? AND org_id = ? AND status = 'active'")
    .get(body.studentId, orgId) as unknown as { id: string } | undefined;
  if (!student) throw notFound("Aluno ativo não encontrado");

  const id = `ren_${randomUUID()}`;
  const timestamp = nowISO();

  db.prepare(
    `INSERT INTO renegotiations
       (id, org_id, student_id, original_amount_cents, agreed_amount_cents,
        installments, first_due_date, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
  ).run(
    id,
    orgId,
    body.studentId,
    body.originalAmountCents,
    body.agreedAmountCents,
    body.installments,
    body.firstDueDate,
    timestamp,
    timestamp,
  );

  const row = db
    .prepare(
      `SELECT id, student_id, original_amount_cents, agreed_amount_cents, installments,
              first_due_date, status, created_at, updated_at
         FROM renegotiations WHERE id = ? AND org_id = ?`,
    )
    .get(id, orgId) as unknown as RenegotiationRow | undefined;
  if (!row) throw notFound("Acordo não encontrado após criação");

  return {
    id: row.id,
    studentId: row.student_id,
    originalAmountCents: Number(row.original_amount_cents),
    agreedAmountCents: Number(row.agreed_amount_cents),
    installments: Number(row.installments),
    firstDueDate: row.first_due_date,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
