import type { ModuleId, QueueItem, Segment } from "../../../shared/contracts.js";
import { resolveModules } from "../../../shared/modules.js";
import { getDb } from "../db/client.js";
import {
  addDays,
  daysAgoISO,
  diffDays,
  todayISO,
  weekSequence,
} from "../lib/format.js";
import { listQueueItems } from "../services/students.js";
import type {
  ActionSummary,
  AssessmentSummary,
  ClassAttendanceWeek,
  ClassRecord,
  EnrollmentRecord,
  EquipmentIncidentSummary,
  EquipmentRecord,
  MaintenanceEventSummary,
  MaintenancePlanSummary,
  PaymentAggregate,
  PaymentAttemptSummary,
  PaymentRow,
  ProblemContext,
  RenegotiationRecord,
  RevenueContext,
  StudentContractRecord,
  StudentRecord,
  SupplierContractRecord,
  TrainingPlanSummary,
} from "./types.js";

interface OrgRow {
  id: string;
  name: string;
  segment: Segment;
  city: string;
  plan: string;
  modules_json: string | null;
}

interface StudentRow {
  id: string;
  name: string;
  email: string;
  phone: string;
  unit_id: string;
  unit_name: string;
  plan_name: string;
  plan_value_cents: number;
  joined_at: string;
}

interface AttendanceAggregateRow {
  student_id: string;
  last_visit: string | null;
  recent30: number | null;
  recent21: number | null;
  prev30: number | null;
}

interface EnrollmentRow {
  student_id: string;
  class_id: string;
  started_at: string;
}

interface ClassRow {
  id: string;
  unit_id: string;
  name: string;
  modality: string;
  weekday: number;
  start_time: string;
  duration_min: number;
  capacity: number;
  instructor: string;
}

interface ClassAttendanceRow {
  class_id: string;
  date: string;
  present: number | null;
  absent: number | null;
}

interface PaymentAggregateRow {
  student_id: string;
  total: number;
  oldest: string;
  amount: number;
}

interface PaymentAttemptRow {
  id: string;
  payment_id: string;
  attempted_at: string;
  result: "success" | "failed" | "chargeback";
  reason: string | null;
  student_id: string;
  amount_cents: number;
  due_date: string;
  method: string | null;
  external_id: string | null;
}

interface AssessmentRow {
  id: string;
  student_id: string;
  date: string;
  type: string;
  professional: string | null;
  next_due_at: string | null;
}

interface TrainingPlanRow {
  id: string;
  student_id: string;
  updated_at: string;
  status: "active" | "stale";
  instructor: string;
  started_at: string | null;
  next_review_at: string | null;
  prescribed_sessions_per_week: number | null;
}

interface ActionRow {
  id: string;
  student_id: string;
  kind: string;
  outcome: string;
  created_by: string;
  created_at: string;
  returned_at: string | null;
}

interface EquipmentRow {
  id: string;
  unit_id: string;
  name: string;
  category: string;
  brand: string | null;
  model: string | null;
  serial: string | null;
  criticality: "low" | "medium" | "high";
  replacement_value_cents: number;
  status: "active" | "maintenance" | "down" | "retired";
  warranty_until: string | null;
  updated_at: string;
}

interface MaintenancePlanRow {
  id: string;
  equipment_id: string;
  interval_days: number | null;
  responsible: string | null;
  last_done_at: string | null;
  next_due_at: string | null;
  active: number;
}

interface MaintenanceEventRow {
  id: string;
  equipment_id: string;
  kind: "preventive" | "corrective" | "inspection";
  status: "scheduled" | "in_progress" | "done" | "cancelled";
  started_at: string | null;
  finished_at: string | null;
  cost_cents: number;
  supplier: string | null;
}

interface IncidentRow {
  id: string;
  equipment_id: string;
  reported_at: string;
  description: string;
  severity: "low" | "medium" | "high";
  status: "open" | "resolved";
  resolved_at: string | null;
}

interface SupplierContractRow {
  id: string;
  unit_id: string | null;
  supplier: string;
  category: string;
  monthly_value_cents: number;
  started_at: string | null;
  ends_at: string | null;
  auto_renew: number;
  notice_days: number;
  next_adjustment_at: string | null;
  adjustment_index: string | null;
  status: "active" | "expiring" | "cancelled" | "expired";
}

interface StudentContractRow {
  id: string;
  student_id: string;
  plan_name: string;
  monthly_value_cents: number;
  started_at: string;
  ends_at: string | null;
  billing_method: string | null;
  card_status: string | null;
  card_expiry: string | null;
  next_adjustment_at: string | null;
  adjustment_index: string | null;
  status: "active" | "cancelled" | "expired";
}

interface RenegotiationRow {
  id: string;
  student_id: string;
  original_amount_cents: number;
  agreed_amount_cents: number;
  installments: number;
  first_due_date: string;
  status: "active" | "broken" | "completed";
}

function hasModule(modules: ModuleId[], module: ModuleId): boolean {
  return modules.includes(module);
}

function addAggregate(
  map: Map<string, PaymentAggregate>,
  row: PaymentAggregateRow,
): void {
  map.set(row.student_id, {
    studentId: row.student_id,
    count: Number(row.total),
    oldestDueDate: row.oldest,
    totalCents: Number(row.amount),
  });
}

/**
 * Carrega todo o contexto da organização em lote. Nenhum detector faz
 * consulta por aluno: o que muda por sujeito já está nos mapas abaixo.
 */
export function loadProblemContext(
  orgId: string,
  options: { reference?: string } = {},
): ProblemContext {
  const db = getDb();
  const reference = options.reference ?? todayISO();

  const org = db
    .prepare(
      "SELECT id, name, segment, city, plan, modules_json FROM organizations WHERE id = ?",
    )
    .get(orgId) as unknown as OrgRow | undefined;
  if (!org) throw new Error(`Organização ${orgId} não encontrada`);

  const modules = resolveModules(org.plan, org.modules_json);
  const enabledModules = new Set<ModuleId>(modules);
  const occupancyOn = enabledModules.has("occupancy");
  const equipmentOn = enabledModules.has("equipment");
  const contractsOn = enabledModules.has("contracts");
  const receivablesOn = enabledModules.has("receivables");

  const studentRows = db
    .prepare(
      `SELECT s.id, s.name, s.email, s.phone, s.unit_id, u.name AS unit_name,
              s.plan_name, s.plan_value_cents, s.joined_at
         FROM students s
         JOIN units u ON u.id = s.unit_id
        WHERE s.org_id = ? AND s.status = 'active'`,
    )
    .all(orgId) as unknown as StudentRow[];

  const queueItems = listQueueItems(orgId, { bands: ["high", "mid"], limit: 500 }).items;
  const queueById = new Map(queueItems.map((item) => [item.id, item]));

  const students = new Map<string, StudentRecord>();
  for (const row of studentRows) {
    students.set(row.id, {
      id: row.id,
      name: row.name,
      email: row.email,
      phone: row.phone,
      unitId: row.unit_id,
      unitName: row.unit_name,
      planName: row.plan_name,
      planValueCents: Number(row.plan_value_cents),
      joinedAt: row.joined_at,
      queueItem: queueById.get(row.id) ?? null,
    });
  }

  /* Presença: três janelas em uma consulta, mais a última visita. */
  const lastVisit = new Map<string, string>();
  const attendance30d = new Map<string, number>();
  const attendance21d = new Map<string, number>();
  const attendancePrev30d = new Map<string, number>();

  const attendanceRows = db
    .prepare(
      `SELECT a.student_id,
              MAX(a.date) AS last_visit,
              SUM(CASE WHEN a.date >= ? THEN 1 ELSE 0 END) AS recent30,
              SUM(CASE WHEN a.date >= ? THEN 1 ELSE 0 END) AS recent21,
              SUM(CASE WHEN a.date >= ? AND a.date < ? THEN 1 ELSE 0 END) AS prev30
         FROM attendance a
         JOIN students s ON s.id = a.student_id
        WHERE s.org_id = ? AND a.present = 1 AND a.date >= ?
        GROUP BY a.student_id`,
    )
    .all(
      daysAgoISO(30, reference),
      daysAgoISO(21, reference),
      daysAgoISO(60, reference),
      daysAgoISO(30, reference),
      orgId,
      daysAgoISO(60, reference),
    ) as unknown as AttendanceAggregateRow[];

  for (const row of attendanceRows) {
    if (row.last_visit) lastVisit.set(row.student_id, row.last_visit);
    attendance30d.set(row.student_id, Number(row.recent30 ?? 0));
    attendance21d.set(row.student_id, Number(row.recent21 ?? 0));
    attendancePrev30d.set(row.student_id, Number(row.prev30 ?? 0));
  }

  const allVisits = db
    .prepare(
      `SELECT a.student_id, MAX(a.date) AS last_visit
         FROM attendance a
         JOIN students s ON s.id = a.student_id
        WHERE s.org_id = ? AND a.present = 1
        GROUP BY a.student_id`,
    )
    .all(orgId) as unknown as { student_id: string; last_visit: string | null }[];
  for (const row of allVisits) {
    if (row.last_visit) lastVisit.set(row.student_id, row.last_visit);
  }

  /* Turmas, matrículas, fila e presença por turma. */
  const classes = new Map<string, ClassRecord>();
  const enrollmentsByStudent = new Map<string, EnrollmentRecord[]>();
  const enrollmentsByClass = new Map<string, EnrollmentRecord[]>();
  const waitlist = new Map<string, number>();

  if (occupancyOn) {
    const classRows = db
      .prepare(
        `SELECT id, unit_id, name, modality, weekday, start_time, duration_min, capacity, instructor
           FROM classes WHERE org_id = ? ORDER BY weekday, start_time`,
      )
      .all(orgId) as unknown as ClassRow[];

    for (const row of classRows) {
      classes.set(row.id, {
        id: row.id,
        unitId: row.unit_id,
        name: row.name,
        modality: row.modality,
        weekday: Number(row.weekday),
        startTime: row.start_time,
        durationMin: Number(row.duration_min),
        capacity: Number(row.capacity),
        instructor: row.instructor,
        enrolled: 0,
        avgTicketCents: 0,
        firstEnrollmentAt: null,
        waitlistCount: 0,
        attendancePresent28d: 0,
        attendanceAbsent28d: 0,
        weeks: [],
      });
    }

    const enrollmentRows = db
      .prepare(
        `SELECT e.student_id, e.class_id, e.started_at
           FROM enrollments e
           JOIN students s ON s.id = e.student_id
           JOIN classes c ON c.id = e.class_id
          WHERE s.org_id = ? AND s.status = 'active' AND e.ended_at IS NULL`,
      )
      .all(orgId) as unknown as EnrollmentRow[];

    for (const row of enrollmentRows) {
      const enrollment: EnrollmentRecord = {
        studentId: row.student_id,
        classId: row.class_id,
        startedAt: row.started_at,
      };
      const studentList = enrollmentsByStudent.get(row.student_id) ?? [];
      studentList.push(enrollment);
      enrollmentsByStudent.set(row.student_id, studentList);

      const classList = enrollmentsByClass.get(row.class_id) ?? [];
      classList.push(enrollment);
      enrollmentsByClass.set(row.class_id, classList);
    }

    const waitlistRows = db
      .prepare(
        `SELECT class_id, COUNT(*) AS total
           FROM class_waitlist WHERE org_id = ? AND status = 'waiting'
          GROUP BY class_id`,
      )
      .all(orgId) as unknown as { class_id: string; total: number }[];
    for (const row of waitlistRows) waitlist.set(row.class_id, Number(row.total));

    const weeks = weekSequence(28, reference);
    const attendanceDaily = db
      .prepare(
        `SELECT a.class_id, a.date,
                SUM(CASE WHEN a.present = 1 THEN 1 ELSE 0 END) AS present,
                SUM(CASE WHEN a.present = 0 THEN 1 ELSE 0 END) AS absent
           FROM attendance a
           JOIN students s ON s.id = a.student_id
          WHERE s.org_id = ? AND a.class_id IS NOT NULL AND a.date >= ?
          GROUP BY a.class_id, a.date`,
      )
      .all(orgId, addDays(reference, -28)) as unknown as ClassAttendanceRow[];

    const dailyByClass = new Map<string, ClassAttendanceRow[]>();
    for (const row of attendanceDaily) {
      const list = dailyByClass.get(row.class_id) ?? [];
      list.push(row);
      dailyByClass.set(row.class_id, list);
    }

    for (const klass of classes.values()) {
      const enrolled = enrollmentsByClass.get(klass.id) ?? [];
      klass.enrolled = enrolled.length;
      klass.firstEnrollmentAt =
        enrolled.length > 0
          ? enrolled.reduce(
              (oldest, item) => (item.startedAt < oldest ? item.startedAt : oldest),
              enrolled[0]?.startedAt ?? reference,
            )
          : null;
      klass.waitlistCount = waitlist.get(klass.id) ?? 0;
      klass.avgTicketCents =
        enrolled.length > 0
          ? Math.round(
              enrolled.reduce(
                (sum, item) => sum + (students.get(item.studentId)?.planValueCents ?? 0),
                0,
              ) / enrolled.length,
            )
          : 0;

      const classWeeks: ClassAttendanceWeek[] = weeks.map((week) => ({
        start: week.start,
        end: week.end,
        present: 0,
        absent: 0,
      }));
      for (const day of dailyByClass.get(klass.id) ?? []) {
        const index = classWeeks.findIndex(
          (week) => day.date >= week.start && day.date <= week.end,
        );
        const bucket = index >= 0 ? classWeeks[index] : undefined;
        if (!bucket) continue;
        bucket.present += Number(day.present ?? 0);
        bucket.absent += Number(day.absent ?? 0);
        klass.attendancePresent28d += Number(day.present ?? 0);
        klass.attendanceAbsent28d += Number(day.absent ?? 0);
      }
      klass.weeks = classWeeks;
    }
  }

  /* Pagamentos em aberto, tentativas, contratos do aluno e acordos. */
  const openByStudent = new Map<string, PaymentAggregate>();
  const dueSoonByStudent = new Map<string, PaymentAggregate>();

  const openRows = db
    .prepare(
      `SELECT p.student_id, COUNT(*) AS total, MIN(p.due_date) AS oldest,
              COALESCE(SUM(p.amount_cents), 0) AS amount
         FROM payments p
         JOIN students s ON s.id = p.student_id
        WHERE s.org_id = ? AND s.status = 'active' AND p.paid_at IS NULL AND p.due_date < ?
        GROUP BY p.student_id`,
    )
    .all(orgId, reference) as unknown as PaymentAggregateRow[];
  for (const row of openRows) addAggregate(openByStudent, row);

  const dueSoonRows = db
    .prepare(
      `SELECT p.student_id, COUNT(*) AS total, MIN(p.due_date) AS oldest,
              COALESCE(SUM(p.amount_cents), 0) AS amount
         FROM payments p
         JOIN students s ON s.id = p.student_id
        WHERE s.org_id = ? AND s.status = 'active' AND p.paid_at IS NULL
          AND p.due_date >= ? AND p.due_date <= ?
        GROUP BY p.student_id`,
    )
    .all(orgId, reference, addDays(reference, 7)) as unknown as PaymentAggregateRow[];
  for (const row of dueSoonRows) addAggregate(dueSoonByStudent, row);

  const attemptsByStudent = new Map<string, PaymentAttemptSummary[]>();
  const paidById = new Map<string, PaymentRow>();
  if (receivablesOn) {
    const attemptRows = db
      .prepare(
        `SELECT pa.id, pa.payment_id, pa.attempted_at, pa.result, pa.reason,
                p.student_id, p.amount_cents, p.due_date, p.method, p.external_id
           FROM payment_attempts pa
           JOIN payments p ON p.id = pa.payment_id
           JOIN students s ON s.id = p.student_id
          WHERE s.org_id = ?
          ORDER BY pa.attempted_at DESC`,
      )
      .all(orgId) as unknown as PaymentAttemptRow[];

    for (const row of attemptRows) {
      const attempt: PaymentAttemptSummary = {
        id: row.id,
        studentId: row.student_id,
        paymentId: row.payment_id,
        attemptedAt: row.attempted_at,
        result: row.result,
        reason: row.reason,
        amountCents: Number(row.amount_cents),
      };
      const list = attemptsByStudent.get(row.student_id) ?? [];
      list.push(attempt);
      attemptsByStudent.set(row.student_id, list);

      paidById.set(row.payment_id, {
        studentId: row.student_id,
        amountCents: Number(row.amount_cents),
        dueDate: row.due_date,
        method: row.method,
        externalId: row.external_id,
      });
    }
  }

  const studentContracts = new Map<string, StudentContractRecord[]>();
  if (receivablesOn) {
    const contractRows = db
      .prepare(
        `SELECT id, student_id, plan_name, monthly_value_cents, started_at, ends_at,
                billing_method, card_status, card_expiry, next_adjustment_at,
                adjustment_index, status
           FROM student_contracts
          WHERE org_id = ? AND status = 'active'`,
      )
      .all(orgId) as unknown as StudentContractRow[];

    for (const row of contractRows) {
      const record: StudentContractRecord = {
        id: row.id,
        studentId: row.student_id,
        planName: row.plan_name,
        monthlyValueCents: Number(row.monthly_value_cents),
        startedAt: row.started_at,
        endsAt: row.ends_at,
        billingMethod: row.billing_method,
        cardStatus: row.card_status,
        cardExpiry: row.card_expiry,
        nextAdjustmentAt: row.next_adjustment_at,
        adjustmentIndex: row.adjustment_index,
        status: row.status,
      };
      const list = studentContracts.get(row.student_id) ?? [];
      list.push(record);
      studentContracts.set(row.student_id, list);
    }
  }

  const renegotiations = new Map<string, RenegotiationRecord[]>();
  if (receivablesOn) {
    const rows = db
      .prepare(
        `SELECT id, student_id, original_amount_cents, agreed_amount_cents, installments,
                first_due_date, status
           FROM renegotiations
          WHERE org_id = ? AND status IN ('active', 'broken')`,
      )
      .all(orgId) as unknown as RenegotiationRow[];
    for (const row of rows) {
      const record: RenegotiationRecord = {
        id: row.id,
        studentId: row.student_id,
        originalAmountCents: Number(row.original_amount_cents),
        agreedAmountCents: Number(row.agreed_amount_cents),
        installments: Number(row.installments),
        firstDueDate: row.first_due_date,
        status: row.status,
      };
      const list = renegotiations.get(row.student_id) ?? [];
      list.push(record);
      renegotiations.set(row.student_id, list);
    }
  }

  /* Avaliações e planos de treino: a última linha de cada aluno, em lote. */
  const assessments = new Map<string, AssessmentSummary>();
  const assessmentRows = db
    .prepare(
      `SELECT id, student_id, date, type, professional, next_due_at
         FROM (
           SELECT a.id, a.student_id, a.date, a.type, a.professional, a.next_due_at,
                  ROW_NUMBER() OVER (
                    PARTITION BY a.student_id ORDER BY a.date DESC, a.id DESC
                  ) AS rn
             FROM assessments a
             JOIN students s ON s.id = a.student_id
            WHERE s.org_id = ?
         )
        WHERE rn = 1`,
    )
    .all(orgId) as unknown as AssessmentRow[];
  for (const row of assessmentRows) {
    assessments.set(row.student_id, {
      id: row.id,
      studentId: row.student_id,
      date: row.date,
      type: row.type,
      professional: row.professional,
      nextDueAt: row.next_due_at,
    });
  }

  const trainingPlans = new Map<string, TrainingPlanSummary>();
  const trainingRows = db
    .prepare(
      `SELECT id, student_id, updated_at, status, instructor, started_at,
              next_review_at, prescribed_sessions_per_week
         FROM (
           SELECT t.id, t.student_id, t.updated_at, t.status, t.instructor, t.started_at,
                  t.next_review_at, t.prescribed_sessions_per_week,
                  ROW_NUMBER() OVER (
                    PARTITION BY t.student_id ORDER BY t.updated_at DESC, t.id DESC
                  ) AS rn
             FROM training_plans t
             JOIN students s ON s.id = t.student_id
            WHERE s.org_id = ?
         )
        WHERE rn = 1`,
    )
    .all(orgId) as unknown as TrainingPlanRow[];
  for (const row of trainingRows) {
    trainingPlans.set(row.student_id, {
      id: row.id,
      studentId: row.student_id,
      updatedAt: row.updated_at,
      status: row.status,
      instructor: row.instructor,
      startedAt: row.started_at,
      nextReviewAt: row.next_review_at,
      prescribedSessionsPerWeek:
        row.prescribed_sessions_per_week === null
          ? null
          : Number(row.prescribed_sessions_per_week),
    });
  }

  /* Ações: último contato por aluno e a lista recente para o detector de equipe. */
  const actions: ActionSummary[] = [];
  const actionRows = db
    .prepare(
      `SELECT id, student_id, kind, outcome, created_by, created_at, returned_at
         FROM actions
        WHERE org_id = ? AND created_at >= ?
        ORDER BY created_at DESC`,
    )
    .all(orgId, `${daysAgoISO(90, reference)}T00:00:00.000Z`) as unknown as ActionRow[];
  for (const row of actionRows) {
    actions.push({
      id: row.id,
      studentId: row.student_id,
      kind: row.kind,
      outcome: row.outcome,
      createdBy: row.created_by,
      createdAt: row.created_at,
      returnedAt: row.returned_at,
    });
  }

  const lastActionByStudent = new Map<string, ActionSummary>();
  for (const action of actions) {
    if (!lastActionByStudent.has(action.studentId)) {
      lastActionByStudent.set(action.studentId, action);
    }
  }

  /* Receita recorrente: usada no impacto de equipamento parado. */
  const byUnit = new Map<string, { monthlyCents: number; perDayCents: number }>();
  let monthlyCents = 0;
  for (const student of students.values()) {
    monthlyCents += student.planValueCents;
    const bucket = byUnit.get(student.unitId) ?? { monthlyCents: 0, perDayCents: 0 };
    bucket.monthlyCents += student.planValueCents;
    byUnit.set(student.unitId, bucket);
  }
  for (const bucket of byUnit.values()) {
    bucket.perDayCents = Math.round(bucket.monthlyCents / 30);
  }
  const revenue: RevenueContext = {
    monthlyCents,
    perDayCents: Math.round(monthlyCents / 30),
    byUnit,
  };

  /* Equipamentos: só carrega quando o módulo está habilitado. */
  let equipment: EquipmentRecord[] = [];
  if (equipmentOn) {
    const equipmentRows = db
      .prepare(
        `SELECT id, unit_id, name, category, brand, model, serial, criticality,
                replacement_value_cents, status, warranty_until, updated_at
           FROM equipment
          WHERE org_id = ? AND status != 'retired'`,
      )
      .all(orgId) as unknown as EquipmentRow[];

    const planRows = db
      .prepare(
        `SELECT id, equipment_id, interval_days, responsible, last_done_at, next_due_at, active
           FROM maintenance_plans WHERE org_id = ? AND active = 1`,
      )
      .all(orgId) as unknown as MaintenancePlanRow[];

    const eventRows = db
      .prepare(
        `SELECT id, equipment_id, kind, status, started_at, finished_at, cost_cents, supplier
           FROM maintenance_events
          WHERE org_id = ?
            AND COALESCE(finished_at, started_at, created_at) >= ?`,
      )
      .all(orgId, addDays(reference, -365)) as unknown as MaintenanceEventRow[];

    const incidentRows = db
      .prepare(
        `SELECT id, equipment_id, reported_at, description, severity, status, resolved_at
           FROM equipment_incidents
          WHERE org_id = ? AND (status = 'open' OR reported_at >= ?)`,
      )
      .all(orgId, addDays(reference, -90)) as unknown as IncidentRow[];

    const plansByEquipment = new Map<string, MaintenancePlanSummary[]>();
    for (const row of planRows) {
      const list = plansByEquipment.get(row.equipment_id) ?? [];
      list.push({
        id: row.id,
        equipmentId: row.equipment_id,
        intervalDays: row.interval_days === null ? null : Number(row.interval_days),
        responsible: row.responsible,
        lastDoneAt: row.last_done_at,
        nextDueAt: row.next_due_at,
        active: row.active === 1,
      });
      plansByEquipment.set(row.equipment_id, list);
    }

    const eventsByEquipment = new Map<string, MaintenanceEventSummary[]>();
    for (const row of eventRows) {
      const list = eventsByEquipment.get(row.equipment_id) ?? [];
      list.push({
        id: row.id,
        equipmentId: row.equipment_id,
        kind: row.kind,
        status: row.status,
        startedAt: row.started_at,
        finishedAt: row.finished_at,
        costCents: Number(row.cost_cents),
        supplier: row.supplier,
      });
      eventsByEquipment.set(row.equipment_id, list);
    }

    const incidentsByEquipment = new Map<string, EquipmentIncidentSummary[]>();
    for (const row of incidentRows) {
      const list = incidentsByEquipment.get(row.equipment_id) ?? [];
      list.push({
        id: row.id,
        equipmentId: row.equipment_id,
        reportedAt: row.reported_at,
        description: row.description,
        severity: row.severity,
        status: row.status,
        resolvedAt: row.resolved_at,
      });
      incidentsByEquipment.set(row.equipment_id, list);
    }

    equipment = equipmentRows.map((row) => {
      const events = eventsByEquipment.get(row.id) ?? [];
      const incidentList = incidentsByEquipment.get(row.id) ?? [];
      const corrective = events.filter(
        (event) =>
          event.kind === "corrective" &&
          event.status === "done" &&
          (event.finishedAt ?? event.startedAt ?? "") >= addDays(reference, -365),
      );
      const recent = corrective.filter(
        (event) => (event.finishedAt ?? event.startedAt ?? "") >= addDays(reference, -90),
      );
      const lastCorrective = corrective.reduce<MaintenanceEventSummary | null>(
        (latest, event) => {
          const date = event.finishedAt ?? event.startedAt ?? "";
          const latestDate = latest?.finishedAt ?? latest?.startedAt ?? "";
          return date > latestDate ? event : latest;
        },
        null,
      );
      const openIncidentDays = incidentList
        .filter((incident) => incident.status === "open")
        .reduce(
          (max, incident) => Math.max(max, diffDays(incident.reportedAt, reference)),
          0,
        );

      return {
        id: row.id,
        unitId: row.unit_id,
        name: row.name,
        category: row.category,
        brand: row.brand,
        model: row.model,
        serial: row.serial,
        criticality: row.criticality,
        replacementValueCents: Number(row.replacement_value_cents),
        status: row.status,
        warrantyUntil: row.warranty_until,
        updatedAt: row.updated_at,
        plans: plansByEquipment.get(row.id) ?? [],
        events,
        incidents: incidentList,
        lastCorrectiveCostCents: Number(lastCorrective?.costCents ?? 0),
        correctiveCost12mCents: corrective.reduce(
          (sum, event) => sum + event.costCents,
          0,
        ),
        correctiveCount90d: recent.length,
        openIncidentDays,
      };
    });
  }

  /* Contratos de fornecedor: só no módulo de contratos. */
  let supplierContracts: SupplierContractRecord[] = [];
  if (contractsOn) {
    const rows = db
      .prepare(
        `SELECT id, unit_id, supplier, category, monthly_value_cents, started_at, ends_at,
                auto_renew, notice_days, next_adjustment_at, adjustment_index, status
           FROM supplier_contracts
          WHERE org_id = ? AND status != 'cancelled'
          ORDER BY ends_at ASC`,
      )
      .all(orgId) as unknown as SupplierContractRow[];
    supplierContracts = rows.map((row) => ({
      id: row.id,
      unitId: row.unit_id,
      supplier: row.supplier,
      category: row.category,
      monthlyValueCents: Number(row.monthly_value_cents),
      startedAt: row.started_at,
      endsAt: row.ends_at,
      autoRenew: row.auto_renew === 1,
      noticeDays: Number(row.notice_days),
      nextAdjustmentAt: row.next_adjustment_at,
      adjustmentIndex: row.adjustment_index,
      status: row.status,
    }));
  }

  return {
    orgId,
    org: {
      id: org.id,
      name: org.name,
      segment: org.segment,
      city: org.city,
      plan: org.plan,
      modulesJson: org.modules_json,
    },
    reference,
    modules,
    enabledModules,
    niche: org.segment,
    students,
    queue: queueItems,
    queueById,
    lastVisit,
    attendance30d,
    attendance21d,
    attendancePrev30d,
    classes,
    enrollmentsByStudent,
    enrollmentsByClass,
    payments: {
      openByStudent,
      dueSoonByStudent,
      attemptsByStudent,
      paidById,
    },
    assessments,
    trainingPlans,
    actions,
    lastActionByStudent,
    equipment,
    supplierContracts,
    studentContracts,
    renegotiations,
    waitlist,
    revenue,
    claimedStudentIds: new Set<string>(),
  };
}

export function moduleEnabled(ctx: ProblemContext, module: ModuleId): boolean {
  return hasModule(ctx.modules, module);
}
