import type {
  ActionKind,
  ActionOutcome,
  ActionRecord,
  AttendanceRecord,
  PaymentRecord,
  PaymentStatus,
  QueueItem,
  RiskBand,
  RiskReason,
  ScoreBreakdownItem,
  StudentClass,
  StudentDetail,
  TimelineEvent,
} from "../../../shared/contracts.js";
import { getDb } from "../db/client.js";
import {
  addDays,
  daysAgoISO,
  diffDays,
  formatBRL,
  formatDateBR,
  initials,
  todayISO,
  weekdayLabel,
} from "../lib/format.js";
import { parseStoredScore } from "./scoring.js";
import { buildOutreach } from "./outreach.js";
import { getNiche } from "./niche.js";
import type { NicheConfig } from "../../../shared/niches.js";

interface QueueRow {
  student_id: string;
  snapshot_date: string;
  score: number;
  band: RiskBand;
  reasons_json: string;
  value_at_risk_cents: number;
  name: string;
  email: string;
  phone: string;
  plan_name: string;
  plan_value_cents: number;
  joined_at: string;
  status: "active" | "cancelled";
  unit_id: string;
  unit_name: string;
}

interface ClassRow {
  id: string;
  name: string;
  modality: string;
  weekday: number;
  start_time: string;
  instructor: string;
  capacity: number;
}

interface ActionRow {
  id: string;
  student_id: string;
  student_name: string;
  kind: ActionKind;
  outcome: ActionOutcome;
  note: string | null;
  created_by: string;
  created_at: string;
}

export interface QueueQuery {
  band?: RiskBand;
  bands?: RiskBand[];
  unitId?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

export function latestSnapshotDate(orgId: string, db = getDb()): string | null {
  const row = db
    .prepare("SELECT MAX(snapshot_date) AS date FROM risk_scores WHERE org_id = ?")
    .get(orgId) as unknown as { date: string | null } | undefined;
  return row?.date ?? null;
}

function searchClause(search: string | undefined, clauses: string[], params: (string | number)[]) {
  if (!search) return;
  const term = `%${search.trim()}%`;
  let clause =
    "(LOWER(s.name) LIKE LOWER(?) OR LOWER(s.email) LIKE LOWER(?) OR LOWER(s.phone) LIKE LOWER(?)";
  params.push(term, term, term);

  // Telefone também casa quando o usuário digita só os dígitos, sem máscara.
  const digits = search.replace(/\D/g, "");
  if (digits.length >= 3) {
    clause +=
      " OR REPLACE(REPLACE(REPLACE(REPLACE(s.phone, '(', ''), ')', ''), ' ', ''), '-', '') LIKE ?";
    params.push(`%${digits}%`);
  }

  clauses.push(`${clause})`);
}

function bandClause(query: QueueQuery, clauses: string[], params: (string | number)[]) {
  if (query.band) {
    clauses.push("rs.band = ?");
    params.push(query.band);
  } else if (query.bands && query.bands.length > 0) {
    clauses.push(`rs.band IN (${query.bands.map(() => "?").join(", ")})`);
    params.push(...query.bands);
  }
}

export function listQueueItems(
  orgId: string,
  query: QueueQuery = {},
): { items: QueueItem[]; total: number } {
  const db = getDb();
  const snapshotDate = latestSnapshotDate(orgId, db);
  if (!snapshotDate) return { items: [], total: 0 };

  const filters: string[] = ["rs.org_id = ?", "rs.snapshot_date = ?"];
  const params: (string | number)[] = [orgId, snapshotDate];

  bandClause(query, filters, params);
  if (query.unitId) {
    filters.push("s.unit_id = ?");
    params.push(query.unitId);
  }
  searchClause(query.search, filters, params);

  const where = filters.join(" AND ");
  const limit = Math.max(1, Math.min(500, query.limit ?? 50));
  const offset = Math.max(0, query.offset ?? 0);

  const countRow = db
    .prepare(
      `SELECT COUNT(*) AS total
         FROM risk_scores rs
         JOIN students s ON s.id = rs.student_id
        WHERE ${where}`,
    )
    .get(...params) as unknown as { total: number };

  const rows = db
    .prepare(
      `SELECT rs.student_id, rs.snapshot_date, rs.score, rs.band, rs.reasons_json,
              rs.value_at_risk_cents, s.name, s.email, s.phone, s.plan_name,
              s.plan_value_cents, s.joined_at, s.status, s.unit_id, u.name AS unit_name
         FROM risk_scores rs
         JOIN students s ON s.id = rs.student_id
         JOIN units u ON u.id = s.unit_id
        WHERE ${where}
        ORDER BY (rs.score * rs.value_at_risk_cents) DESC, rs.score DESC, s.name ASC
        LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset) as unknown as QueueRow[];

  const context = loadQueueContext(orgId, rows.map((row) => row.student_id));
  return { items: rows.map((row) => toQueueItem(row, context)), total: Number(countRow?.total ?? 0) };
}

/* ------------------------------------------------------------------ */
/* Contexto em lote (evita N+1 na fila)                                */
/* ------------------------------------------------------------------ */

interface QueueContext {
  reference: string;
  niche: NicheConfig;
  classes: Map<string, ClassRow>;
  lastVisits: Map<string, string>;
  attendance30d: Map<string, number>;
  lastActions: Map<string, ActionRecord>;
}

function placeholders(count: number): string {
  return Array.from({ length: count }, () => "?").join(", ");
}

/**
 * Carrega turma principal, última visita, frequência de 30 dias e última ação
 * de todos os alunos da página em 4 consultas. Antes eram 4–5 consultas por
 * item; com 40 itens no dashboard isso significava ~180 idas ao banco.
 */
function loadQueueContext(
  orgId: string,
  studentIds: string[],
  reference = todayISO(),
): QueueContext {
  const context: QueueContext = {
    reference,
    niche: getNiche(orgId),
    classes: new Map(),
    lastVisits: new Map(),
    attendance30d: new Map(),
    lastActions: new Map(),
  };
  if (studentIds.length === 0) return context;

  const db = getDb();
  const marks = placeholders(studentIds.length);

  const classRows = db
    .prepare(
      `SELECT student_id, id, name, modality, weekday, start_time, instructor, capacity
         FROM (
           SELECT e.student_id AS student_id, c.id AS id, c.name AS name,
                  c.modality AS modality, c.weekday AS weekday, c.start_time AS start_time,
                  c.instructor AS instructor, c.capacity AS capacity,
                  ROW_NUMBER() OVER (
                    PARTITION BY e.student_id
                    ORDER BY (e.ended_at IS NULL) DESC, c.weekday ASC,
                             c.start_time ASC, e.started_at DESC
                  ) AS rn
             FROM enrollments e
             JOIN classes c ON c.id = e.class_id
            WHERE e.student_id IN (${marks})
         )
        WHERE rn = 1`,
    )
    .all(...studentIds) as unknown as (ClassRow & { student_id: string })[];

  for (const row of classRows) context.classes.set(row.student_id, row);

  const visitRows = db
    .prepare(
      `SELECT student_id, MAX(date) AS last_visit
         FROM attendance
        WHERE present = 1 AND student_id IN (${marks})
        GROUP BY student_id`,
    )
    .all(...studentIds) as unknown as { student_id: string; last_visit: string | null }[];

  for (const row of visitRows) {
    if (row.last_visit) context.lastVisits.set(row.student_id, row.last_visit);
  }

  const attendanceRows = db
    .prepare(
      `SELECT student_id, COUNT(*) AS total
         FROM attendance
        WHERE present = 1 AND date >= ? AND student_id IN (${marks})
        GROUP BY student_id`,
    )
    .all(daysAgoISO(30, reference), ...studentIds) as unknown as {
    student_id: string;
    total: number;
  }[];

  for (const row of attendanceRows) {
    context.attendance30d.set(row.student_id, Number(row.total));
  }

  const actionRows = db
    .prepare(
      `SELECT a.id, a.student_id, s.name AS student_name, a.kind, a.outcome, a.note,
              a.created_by, a.created_at
         FROM (
           SELECT id, student_id, kind, outcome, note, created_by, created_at,
                  ROW_NUMBER() OVER (
                    PARTITION BY student_id ORDER BY created_at DESC
                  ) AS rn
             FROM actions
            WHERE student_id IN (${marks})
         ) a
         JOIN students s ON s.id = a.student_id
        WHERE a.rn = 1`,
    )
    .all(...studentIds) as unknown as ActionRow[];

  for (const row of actionRows) {
    context.lastActions.set(row.student_id, toActionRecord(row));
  }

  return context;
}

function toActionRecord(row: ActionRow): ActionRecord {
  return {
    id: row.id,
    studentId: row.student_id,
    studentName: row.student_name,
    kind: row.kind,
    outcome: row.outcome,
    note: row.note,
    createdBy: row.created_by,
    createdAt: row.created_at,
  };
}

export function latestActionFor(studentId: string): ActionRecord | null {
  const row = getDb()
    .prepare(
      `SELECT a.id, a.student_id, s.name AS student_name, a.kind, a.outcome, a.note,
              a.created_by, a.created_at
         FROM actions a
         JOIN students s ON s.id = a.student_id
        WHERE a.student_id = ?
        ORDER BY a.created_at DESC
        LIMIT 1`,
    )
    .get(studentId) as unknown as ActionRow | undefined;
  return row ? toActionRecord(row) : null;
}

function toQueueItem(row: QueueRow, context: QueueContext): QueueItem {
  const payload = parseStoredScore(row.reasons_json);
  const klass = context.classes.get(row.student_id) ?? null;
  const lastVisitAt = context.lastVisits.get(row.student_id) ?? null;
  const attendance30d = Number(context.attendance30d.get(row.student_id) ?? 0);

  const topReason: RiskReason =
    payload.reasons.find((reason) => reason.code === payload.topCode) ??
    payload.reasons.reduce<RiskReason>(
      (best, reason) => (reason.points > best.points ? reason : best),
      {
        code: "recency",
        label: "Sem aparecer",
        detail: "Frequência em dia",
        points: 0,
      },
    );

  const reference = context.reference;
  const tenureDays = Math.max(0, diffDays(row.joined_at, reference));
  const daysSinceLastVisit = lastVisitAt ? Math.max(0, diffDays(lastVisitAt, reference)) : null;
  const classSchedule = klass ? `${weekdayLabel(klass.weekday)}, ${klass.start_time}` : null;

  const outreach = buildOutreach({
    name: row.name,
    phone: row.phone,
    unitName: row.unit_name,
    planName: row.plan_name,
    planValueCents: row.plan_value_cents,
    className: klass?.name ?? null,
    modality: klass?.modality ?? null,
    classSchedule,
    classWeekday: klass?.weekday ?? null,
    classStartTime: klass?.start_time ?? null,
    instructor: klass?.instructor ?? null,
    riskBand: row.band,
    topReason,
    reasons: payload.reasons,
    daysSinceLastVisit,
    attendance30d,
    tenureDays,
    valueAtRiskCents: row.value_at_risk_cents,
    script: payload.script,
    niche: context.niche,
  });

  return {
    id: row.student_id,
    name: row.name,
    initials: initials(row.name),
    niche: context.niche.id,
    unitId: row.unit_id,
    unitName: row.unit_name,
    planName: row.plan_name,
    planValueCents: row.plan_value_cents,
    phone: row.phone,
    className: klass?.name ?? null,
    classSchedule,
    instructor: klass?.instructor ?? null,
    joinedAt: row.joined_at,
    tenureDays,
    lastVisitAt,
    daysSinceLastVisit,
    attendance30d,
    riskScore: row.score,
    riskBand: row.band,
    valueAtRiskCents: row.value_at_risk_cents,
    topReason,
    reasons: payload.reasons,
    script: payload.script,
    outreach,
    lastAction: context.lastActions.get(row.student_id) ?? null,
  };
}

export function getQueueItem(orgId: string, studentId: string): QueueItem | null {
  const db = getDb();
  const snapshotDate = latestSnapshotDate(orgId, db);
  if (!snapshotDate) return null;

  const row = db
    .prepare(
      `SELECT rs.student_id, rs.snapshot_date, rs.score, rs.band, rs.reasons_json,
              rs.value_at_risk_cents, s.name, s.email, s.phone, s.plan_name,
              s.plan_value_cents, s.joined_at, s.status, s.unit_id, u.name AS unit_name
         FROM risk_scores rs
         JOIN students s ON s.id = rs.student_id
         JOIN units u ON u.id = s.unit_id
        WHERE rs.org_id = ? AND rs.snapshot_date = ? AND rs.student_id = ?`,
    )
    .get(orgId, snapshotDate, studentId) as unknown as QueueRow | undefined;

  if (!row) return null;
  return toQueueItem(row, loadQueueContext(orgId, [studentId]));
}

function listClasses(studentId: string): StudentClass[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT c.id, c.name, c.modality, c.weekday, c.start_time, c.instructor, c.capacity,
              (SELECT COUNT(*) FROM enrollments e2 WHERE e2.class_id = c.id AND e2.ended_at IS NULL) AS enrolled
         FROM enrollments e
         JOIN classes c ON c.id = e.class_id
        WHERE e.student_id = ? AND e.ended_at IS NULL
        ORDER BY c.weekday ASC, c.start_time ASC`,
    )
    .all(studentId) as unknown as (ClassRow & { enrolled: number })[];

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    modality: row.modality,
    weekday: row.weekday,
    weekdayLabel: weekdayLabel(row.weekday),
    startTime: row.start_time,
    instructor: row.instructor,
    capacity: row.capacity,
    enrolled: Number(row.enrolled),
  }));
}

function listPayments(studentId: string): PaymentRecord[] {
  const rows = getDb()
    .prepare(
      `SELECT id, due_date, paid_at, amount_cents, status
         FROM payments WHERE student_id = ?
        ORDER BY due_date DESC LIMIT 12`,
    )
    .all(studentId) as unknown as {
    id: string;
    due_date: string;
    paid_at: string | null;
    amount_cents: number;
    status: PaymentStatus;
  }[];

  return rows.map((row) => ({
    id: row.id,
    dueDate: row.due_date,
    paidAt: row.paid_at,
    amountCents: row.amount_cents,
    status: row.status,
  }));
}

function listAttendance(studentId: string, limit = 60): AttendanceRecord[] {
  const rows = getDb()
    .prepare(
      `SELECT a.date, a.present, c.name AS class_name
         FROM attendance a
         LEFT JOIN classes c ON c.id = a.class_id
        WHERE a.student_id = ?
        ORDER BY a.date DESC
        LIMIT ?`,
    )
    .all(studentId, limit) as unknown as {
    date: string;
    present: number;
    class_name: string | null;
  }[];

  return rows.map((row) => ({
    date: row.date,
    present: row.present === 1,
    className: row.class_name ?? "Turma",
  }));
}

function listAssessments(studentId: string): { id: string; date: string; type: string }[] {
  return getDb()
    .prepare("SELECT id, date, type FROM assessments WHERE student_id = ? ORDER BY date DESC")
    .all(studentId) as unknown as { id: string; date: string; type: string }[];
}

function listActions(studentId: string, limit = 20): ActionRecord[] {
  const rows = getDb()
    .prepare(
      `SELECT a.id, a.student_id, s.name AS student_name, a.kind, a.outcome, a.note,
              a.created_by, a.created_at
         FROM actions a
         JOIN students s ON s.id = a.student_id
        WHERE a.student_id = ?
        ORDER BY a.created_at DESC
        LIMIT ?`,
    )
    .all(studentId, limit) as unknown as ActionRow[];
  return rows.map(toActionRecord);
}

const ACTION_KIND_LABEL: Record<ActionKind, string> = {
  call: "ligação",
  whatsapp: "WhatsApp",
  email: "e-mail",
  visit: "visita",
};

const OUTCOME_LABEL: Record<ActionOutcome, string> = {
  pending: "pendente",
  reached: "aluno atendido",
  returned: "aluno recuperado",
  refused: "recusa registrada",
  no_answer: "sem resposta",
};

function buildTimeline(
  studentId: string,
  payments: PaymentRecord[],
  assessments: { id: string; date: string; type: string }[],
  actions: ActionRecord[],
  status: "active" | "cancelled",
  cancelledAt: string | null,
  cancelReason: string | null,
): TimelineEvent[] {
  const db = getDb();
  const events: TimelineEvent[] = [];

  const enrollments = db
    .prepare(
      `SELECT e.id, e.started_at, c.name
         FROM enrollments e JOIN classes c ON c.id = e.class_id
        WHERE e.student_id = ?
        ORDER BY e.started_at DESC LIMIT 8`,
    )
    .all(studentId) as unknown as { id: string; started_at: string; name: string }[];

  for (const row of enrollments) {
    events.push({
      id: `tl_enr_${row.id}`,
      type: "enrollment",
      date: row.started_at,
      title: `Entrou na turma ${row.name}`,
      detail: `Matrícula iniciada em ${formatDateBR(row.started_at)}`,
      tone: "neutral",
    });
  }

  const visits = db
    .prepare(
      `SELECT a.id, a.date, c.name AS class_name
         FROM attendance a LEFT JOIN classes c ON c.id = a.class_id
        WHERE a.student_id = ? AND a.present = 1
        ORDER BY a.date DESC LIMIT 15`,
    )
    .all(studentId) as unknown as { id: string; date: string; class_name: string | null }[];

  for (const row of visits) {
    events.push({
      id: `tl_visit_${row.id}`,
      type: "visit",
      date: row.date,
      title: "Presença registrada",
      detail: row.class_name ?? "Turma",
      tone: "positive",
    });
  }

  for (const payment of payments.slice(0, 8)) {
    const tone =
      payment.status === "paid" ? "positive" : payment.status === "late" ? "warning" : "danger";
    events.push({
      id: `tl_pay_${payment.id}`,
      type: "payment",
      date: payment.paidAt ?? payment.dueDate,
      title:
        payment.status === "paid"
          ? "Mensalidade paga"
          : payment.status === "late"
            ? "Mensalidade paga com atraso"
            : "Mensalidade em aberto",
      detail: `${formatBRL(payment.amountCents)} · vence ${formatDateBR(payment.dueDate)}`,
      tone,
    });
  }

  for (const assessment of assessments.slice(0, 4)) {
    events.push({
      id: `tl_assess_${assessment.id}`,
      type: "assessment",
      date: assessment.date,
      title: assessment.type,
      detail: `Realizada em ${formatDateBR(assessment.date)}`,
      tone: "neutral",
    });
  }

  for (const action of actions.slice(0, 8)) {
    events.push({
      id: `tl_action_${action.id}`,
      type: "action",
      date: action.createdAt.slice(0, 10),
      title: `Contato por ${ACTION_KIND_LABEL[action.kind]}`,
      detail: `${OUTCOME_LABEL[action.outcome]}${action.note ? ` · ${action.note}` : ""}`,
      tone: action.outcome === "returned" ? "positive" : "warning",
    });
  }

  if (status === "cancelled" && cancelledAt) {
    events.push({
      id: "tl_churn",
      type: "churn",
      date: cancelledAt,
      title: "Cancelamento",
      detail: cancelReason ? `Motivo: ${cancelReason}` : "Matrícula encerrada",
      tone: "danger",
    });
  }

  return events.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 30);
}

function buildAttendanceSeries(studentId: string): { weekLabel: string; visits: number; baseline: number }[] {
  const db = getDb();
  const today = todayISO();
  const weeks: { weekLabel: string; visits: number; baseline: number }[] = [];
  const counts: number[] = [];

  for (let index = 11; index >= 0; index -= 1) {
    const end = addDays(today, -index * 7);
    const start = addDays(end, -6);
    const row = db
      .prepare(
        "SELECT COUNT(*) AS total FROM attendance WHERE student_id = ? AND present = 1 AND date >= ? AND date <= ?",
      )
      .get(studentId, start, end) as unknown as { total: number };
    counts.push(Number(row?.total ?? 0));
    weeks.push({ weekLabel: `${start.slice(8, 10)}/${start.slice(5, 7)}`, visits: 0, baseline: 0 });
  }

  const average = counts.reduce((sum, value) => sum + value, 0) / Math.max(1, counts.length);
  const baseline = Math.round(average * 10) / 10;

  return weeks.map((week, index) => ({
    weekLabel: week.weekLabel,
    visits: counts[index] ?? 0,
    baseline,
  }));
}

export function getStudentDetail(orgId: string, studentId: string): StudentDetail | null {
  const base = getQueueItem(orgId, studentId);
  if (!base) return null;

  const student = getDb()
    .prepare(
      "SELECT email, phone, status, cancelled_at, cancel_reason FROM students WHERE id = ? AND org_id = ?",
    )
    .get(studentId, orgId) as unknown as {
    email: string;
    phone: string;
    status: "active" | "cancelled";
    cancelled_at: string | null;
    cancel_reason: string | null;
  } | undefined;

  if (!student) return null;

  const classes = listClasses(studentId);
  const payments = listPayments(studentId);
  const attendance = listAttendance(studentId);
  const assessments = listAssessments(studentId);
  const actions = listActions(studentId);
  const payload = parseStoredScore(
    (
      getDb()
        .prepare("SELECT reasons_json FROM risk_scores WHERE org_id = ? AND student_id = ? ORDER BY snapshot_date DESC LIMIT 1")
        .get(orgId, studentId) as unknown as { reasons_json: string } | undefined
    )?.reasons_json ?? "{}",
  );

  return {
    ...base,
    email: student.email,
    phone: student.phone,
    status: student.status,
    cancelledAt: student.cancelled_at,
    cancelReason: student.cancel_reason,
    classes,
    payments,
    attendance,
    assessments,
    timeline: buildTimeline(
      studentId,
      payments,
      assessments,
      actions,
      student.status,
      student.cancelled_at,
      student.cancel_reason,
    ),
    actions,
    scoreBreakdown: payload.breakdown as ScoreBreakdownItem[],
    attendanceSeries: buildAttendanceSeries(studentId),
  };
}

/**
 * Alunos contatados há `days`+ dias sem retorno/recusa. Usado pelo e-mail de
 * segunda para a seção "retomar contato".
 */
export function listFollowUpItems(orgId: string, days = 2, limit = 3): QueueItem[] {
  const cutoff = addDays(todayISO(), -days);
  const items = listQueueItems(orgId, { bands: ["high", "mid"], limit: 200 }).items;

  return items
    .filter((item) => {
      const action = item.lastAction;
      if (!action) return false;
      if (action.outcome === "returned" || action.outcome === "refused") return false;
      return action.createdAt.slice(0, 10) <= cutoff;
    })
    .slice(0, limit);
}

export function listActionRecords(orgId: string, days = 30): ActionRecord[] {
  const rows = getDb()
    .prepare(
      `SELECT a.id, a.student_id, s.name AS student_name, a.kind, a.outcome, a.note,
              a.created_by, a.created_at
         FROM actions a
         JOIN students s ON s.id = a.student_id
        WHERE a.org_id = ? AND a.created_at >= ?
        ORDER BY a.created_at DESC`,
    )
    .all(orgId, `${daysAgoISO(days)}T00:00:00.000Z`) as unknown as ActionRow[];
  return rows.map(toActionRecord);
}

export function getActionRecord(orgId: string, actionId: string): ActionRecord | null {
  const row = getDb()
    .prepare(
      `SELECT a.id, a.student_id, s.name AS student_name, a.kind, a.outcome, a.note,
              a.created_by, a.created_at
         FROM actions a
         JOIN students s ON s.id = a.student_id
        WHERE a.id = ? AND a.org_id = ?`,
    )
    .get(actionId, orgId) as unknown as ActionRow | undefined;
  return row ? toActionRecord(row) : null;
}
