import { randomUUID } from "node:crypto";
import type {
  AssessmentRecord,
  AssessmentStatus,
  CreateAssessmentRequest,
  CreateAssessmentResponse,
  TrainingFlag,
  TrainingInstructorSummary,
  TrainingOverviewResponse,
  TrainingPlanStatus,
  TrainingStudent,
  UpsertTrainingPlanRequest,
} from "../../../shared/contracts.js";
import { getDb } from "../db/client.js";
import { addDays, diffDays, nowISO, todayISO } from "../lib/format.js";
import { notFound } from "../lib/http.js";
import { getOrgSummary } from "./analytics.js";

export type TrainingStatusFilter =
  | "all"
  | "missing"
  | "stale"
  | "assessment_overdue"
  | "assessment_due"
  | "adherence_low";

export interface TrainingOverviewOptions {
  status?: TrainingStatusFilter;
  instructor?: string;
}

interface TrainingRow {
  student_id: string;
  name: string;
  phone: string;
  joined_at: string;
  unit_name: string;
  plan_name: string;
  plan_updated_at: string | null;
  plan_status: "active" | "stale" | null;
  plan_instructor: string | null;
  next_review_at: string | null;
  prescribed_sessions_per_week: number | null;
  assessment_date: string | null;
  assessment_next_due_at: string | null;
  attendance_21d: number | null;
  class_instructor: string | null;
}

const ADHERENCE_THRESHOLD = 60;
const PLAN_STALE_DAYS = 90;
const ASSESSMENT_OVERDUE_DAYS = 120;
const ASSESSMENT_MISSING_DAYS = 90;
const REVIEW_DUE_DAYS = 7;

function dateKey(value: string | null | undefined): string | null {
  if (!value) return null;
  return value.slice(0, 10);
}

function loadRows(orgId: string): TrainingRow[] {
  return getDb()
    .prepare(
      `SELECT s.id AS student_id,
              s.name,
              s.phone,
              s.joined_at,
              u.name AS unit_name,
              s.plan_name,
              tp.updated_at AS plan_updated_at,
              tp.status AS plan_status,
              tp.instructor AS plan_instructor,
              tp.next_review_at,
              tp.prescribed_sessions_per_week,
              asm.date AS assessment_date,
              asm.next_due_at AS assessment_next_due_at,
              COALESCE(att.total, 0) AS attendance_21d,
              (SELECT c.instructor
                 FROM enrollments e
                 JOIN classes c ON c.id = e.class_id
                WHERE e.student_id = s.id AND e.ended_at IS NULL
                ORDER BY e.started_at ASC, e.id ASC
                LIMIT 1) AS class_instructor
         FROM students s
         JOIN units u ON u.id = s.unit_id
         LEFT JOIN (
           SELECT t.student_id, t.updated_at, t.status, t.instructor, t.next_review_at,
                  t.prescribed_sessions_per_week,
                  ROW_NUMBER() OVER (
                    PARTITION BY t.student_id ORDER BY t.updated_at DESC, t.id DESC
                  ) AS rn
             FROM training_plans t
             JOIN students ts ON ts.id = t.student_id
            WHERE ts.org_id = ?
         ) tp ON tp.student_id = s.id AND tp.rn = 1
         LEFT JOIN (
           SELECT a.student_id, a.date, a.next_due_at,
                  ROW_NUMBER() OVER (
                    PARTITION BY a.student_id ORDER BY a.date DESC, a.id DESC
                  ) AS rn
             FROM assessments a
             JOIN students ast ON ast.id = a.student_id
            WHERE ast.org_id = ?
         ) asm ON asm.student_id = s.id AND asm.rn = 1
         LEFT JOIN (
           SELECT at.student_id, COUNT(*) AS total
             FROM attendance at
             JOIN students ast ON ast.id = at.student_id
            WHERE ast.org_id = ? AND at.present = 1 AND at.date >= ?
            GROUP BY at.student_id
         ) att ON att.student_id = s.id
        WHERE s.org_id = ? AND s.status = 'active'
        ORDER BY s.name ASC`,
    )
    .all(
      orgId,
      orgId,
      orgId,
      addDays(todayISO(), -21),
      orgId,
    ) as unknown as TrainingRow[];
}

function planStatusFor(
  row: TrainingRow,
  reference: string,
): TrainingPlanStatus {
  if (!row.plan_status) return "missing";
  const updatedAt = dateKey(row.plan_updated_at);
  if (
    row.plan_status === "stale" ||
    !updatedAt ||
    updatedAt < addDays(reference, -PLAN_STALE_DAYS)
  ) {
    return "stale";
  }
  return "active";
}

function assessmentStatusFor(
  row: TrainingRow,
  reference: string,
  tenureDays: number,
): AssessmentStatus {
  const date = dateKey(row.assessment_date);
  if (!date) {
    return tenureDays > ASSESSMENT_MISSING_DAYS ? "missing" : "ok";
  }
  if (diffDays(date, reference) > ASSESSMENT_OVERDUE_DAYS) return "overdue";
  const dueAt = dateKey(row.assessment_next_due_at) ?? addDays(date, ASSESSMENT_OVERDUE_DAYS);
  if (dueAt <= addDays(reference, REVIEW_DUE_DAYS)) return "due";
  return "ok";
}

function assessRow(row: TrainingRow, reference: string): TrainingStudent {
  const today = reference;
  const tenureDays = Math.max(0, diffDays(dateKey(row.joined_at) ?? today, today));
  const planStatus = planStatusFor(row, today);
  const assessmentStatus = assessmentStatusFor(row, today, tenureDays);

  const prescribed =
    row.prescribed_sessions_per_week === null
      ? null
      : Number(row.prescribed_sessions_per_week);
  const attendance = Number(row.attendance_21d ?? 0);
  const expected = prescribed && prescribed > 0 ? prescribed * 3 : 0;
  const adherencePct = expected > 0 ? Math.round((attendance / expected) * 100) : null;

  const nextReviewAt = dateKey(row.next_review_at);
  const lastAssessmentAt = dateKey(row.assessment_date);
  const assessmentDueAt = lastAssessmentAt
    ? dateKey(row.assessment_next_due_at) ??
      addDays(lastAssessmentAt, ASSESSMENT_OVERDUE_DAYS)
    : null;

  const flags: TrainingFlag[] = [];
  if (planStatus === "missing") flags.push("plan_missing");
  if (planStatus === "stale") flags.push("plan_stale");
  if (nextReviewAt && nextReviewAt <= addDays(today, REVIEW_DUE_DAYS)) {
    flags.push("plan_review_due");
  }
  if (adherencePct !== null && adherencePct < ADHERENCE_THRESHOLD) {
    flags.push("adherence_low");
  }
  if (assessmentStatus === "missing") flags.push("assessment_missing");
  if (assessmentStatus === "overdue") flags.push("assessment_overdue");
  if (assessmentStatus === "due") flags.push("assessment_due_soon");

  return {
    studentId: row.student_id,
    name: row.name,
    unitName: row.unit_name,
    planName: row.plan_name,
    phone: row.phone,
    instructor: row.plan_instructor ?? row.class_instructor ?? null,
    planStatus,
    planUpdatedAt: dateKey(row.plan_updated_at),
    nextReviewAt,
    prescribedSessionsPerWeek: prescribed,
    adherencePct,
    lastAssessmentAt,
    assessmentDueAt,
    assessmentStatus,
    flags,
  };
}

function matchesStatus(item: TrainingStudent, status: TrainingStatusFilter): boolean {
  switch (status) {
    case "all":
      return true;
    case "missing":
      return item.planStatus === "missing";
    case "stale":
      return item.planStatus === "stale";
    case "assessment_overdue":
      return item.assessmentStatus === "overdue";
    case "assessment_due":
      return item.assessmentStatus === "due";
    case "adherence_low":
      return item.flags.includes("adherence_low");
    default:
      return true;
  }
}

function instructorSummaries(items: TrainingStudent[]): TrainingInstructorSummary[] {
  const map = new Map<string, TrainingInstructorSummary>();
  for (const item of items) {
    const name = item.instructor ?? "Sem professor";
    const summary = map.get(name) ?? { name, students: 0, overdue: 0, missing: 0 };
    summary.students += 1;
    if (item.planStatus === "stale" || item.assessmentStatus === "overdue") {
      summary.overdue += 1;
    }
    if (item.planStatus === "missing" || item.assessmentStatus === "missing") {
      summary.missing += 1;
    }
    map.set(name, summary);
  }
  return [...map.values()].sort(
    (a, b) => b.students - a.students || a.name.localeCompare(b.name, "pt-BR"),
  );
}

export function getTrainingOverview(
  orgId: string,
  options: TrainingOverviewOptions = {},
): TrainingOverviewResponse {
  const reference = todayISO();
  const items = loadRows(orgId).map((row) => assessRow(row, reference));

  const summary = {
    activeStudents: items.length,
    withPlan: items.filter((item) => item.planStatus !== "missing").length,
    planMissing: items.filter((item) => item.planStatus === "missing").length,
    planStale: items.filter((item) => item.planStatus === "stale").length,
    assessmentOverdue: items.filter((item) => item.assessmentStatus === "overdue").length,
    assessmentDueSoon: items.filter((item) => item.assessmentStatus === "due").length,
    adherenceLow: items.filter((item) => item.flags.includes("adherence_low")).length,
  };

  const status = options.status ?? "all";
  const instructor = options.instructor?.trim().toLocaleLowerCase("pt-BR");
  const filtered = items.filter((item) => {
    if (!matchesStatus(item, status)) return false;
    if (instructor) {
      const name = item.instructor?.toLocaleLowerCase("pt-BR") ?? "";
      if (name !== instructor) return false;
    }
    return true;
  });

  return {
    org: getOrgSummary(orgId),
    generatedAt: nowISO(),
    summary,
    instructors: instructorSummaries(items),
    items: filtered,
  };
}

export function getTrainingStudent(orgId: string, studentId: string): TrainingStudent {
  const reference = todayISO();
  const row = loadRows(orgId).find((item) => item.student_id === studentId);
  if (!row) throw notFound("Aluno ativo não encontrado");
  return assessRow(row, reference);
}

interface StudentContextRow {
  id: string;
  class_instructor: string | null;
}

function loadStudentContext(orgId: string, studentId: string): StudentContextRow {
  const row = getDb()
    .prepare(
      `SELECT s.id,
              (SELECT c.instructor
                 FROM enrollments e
                 JOIN classes c ON c.id = e.class_id
                WHERE e.student_id = s.id AND e.ended_at IS NULL
                ORDER BY e.started_at ASC, e.id ASC
                LIMIT 1) AS class_instructor
         FROM students s
        WHERE s.id = ? AND s.org_id = ? AND s.status = 'active'`,
    )
    .get(studentId, orgId) as unknown as StudentContextRow | undefined;
  if (!row) throw notFound("Aluno ativo não encontrado");
  return row;
}

interface ExistingPlanRow {
  id: string;
  status: "active" | "stale";
  instructor: string;
  started_at: string | null;
  next_review_at: string | null;
  prescribed_sessions_per_week: number | null;
}

export function upsertTrainingPlan(
  orgId: string,
  studentId: string,
  body: UpsertTrainingPlanRequest,
): TrainingStudent {
  const db = getDb();
  const student = loadStudentContext(orgId, studentId);
  const reference = todayISO();

  const existing = db
    .prepare(
      `SELECT id, status, instructor, started_at, next_review_at, prescribed_sessions_per_week
         FROM training_plans
        WHERE student_id = ? AND org_id = ?
        ORDER BY updated_at DESC, id DESC
        LIMIT 1`,
    )
    .get(studentId, orgId) as unknown as ExistingPlanRow | undefined;

  const status = body.status ?? existing?.status ?? "active";
  const instructor =
    body.instructor?.trim() ||
    existing?.instructor ||
    student.class_instructor ||
    "Equipe técnica";
  const startedAt =
    body.startedAt !== undefined
      ? body.startedAt
      : existing
        ? existing.started_at
        : reference;
  const nextReviewAt =
    body.nextReviewAt !== undefined
      ? body.nextReviewAt
      : existing
        ? existing.next_review_at
        : addDays(reference, 90);
  const prescribed =
    body.prescribedSessionsPerWeek !== undefined
      ? body.prescribedSessionsPerWeek
      : existing?.prescribed_sessions_per_week ?? null;
  const updatedAt = nowISO();

  if (existing) {
    db.prepare(
      `UPDATE training_plans
          SET updated_at = ?, status = ?, instructor = ?, started_at = ?,
              next_review_at = ?, prescribed_sessions_per_week = ?, source = 'manual'
        WHERE id = ? AND org_id = ?`,
    ).run(
      updatedAt,
      status,
      instructor,
      startedAt,
      nextReviewAt,
      prescribed,
      existing.id,
      orgId,
    );
  } else {
    db.prepare(
      `INSERT INTO training_plans
         (id, org_id, student_id, updated_at, status, instructor, started_at,
          next_review_at, prescribed_sessions_per_week, source)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'manual')`,
    ).run(
      `trp_${randomUUID()}`,
      orgId,
      studentId,
      updatedAt,
      status,
      instructor,
      startedAt,
      nextReviewAt,
      prescribed,
    );
  }

  return getTrainingStudent(orgId, studentId);
}

export function createAssessment(
  orgId: string,
  input: CreateAssessmentRequest,
): CreateAssessmentResponse {
  const db = getDb();
  loadStudentContext(orgId, input.studentId);

  const date = input.date ?? todayISO();
  const nextDueAt =
    input.nextDueAt !== undefined && input.nextDueAt !== null
      ? input.nextDueAt
      : addDays(date, ASSESSMENT_OVERDUE_DAYS);
  const id = `asm_manual_${randomUUID()}`;
  const professional = input.professional?.trim() || null;

  db.prepare(
    `INSERT INTO assessments
       (id, org_id, student_id, date, type, professional, next_due_at, source)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'manual')`,
  ).run(
    id,
    orgId,
    input.studentId,
    date,
    input.type ?? "periodic",
    professional,
    nextDueAt,
  );

  const assessment: AssessmentRecord = {
    id,
    studentId: input.studentId,
    date,
    type: input.type ?? "periodic",
    professional,
    nextDueAt,
  };

  return {
    assessment,
    training: getTrainingStudent(orgId, input.studentId),
  };
}
