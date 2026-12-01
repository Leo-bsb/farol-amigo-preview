import { fakerPT_BR as faker } from "@faker-js/faker";
import { getDb, inTransaction, resetDb } from "./client.js";
import {
  ACTION_AUTHORS,
  ACTION_NOTES,
  ORGS,
  SEED,
  type ClassConfig,
  type OrgConfig,
  type PlanConfig,
} from "./seed-config.js";
import { recomputeAll } from "../services/scoring.js";
import { seedOperations } from "./seed-operations.js";
import { NICHES } from "../../../shared/niches.js";
import {
  addDays,
  clamp,
  daysAgoISO,
  diffDays,
  isValidISODate,
  monthSequence,
  nowISO,
  slugify,
  todayISO,
  weekdayIndex,
} from "../lib/format.js";

/* ------------------------------------------------------------------ */
/* PRNG determinístico                                                 */
/* ------------------------------------------------------------------ */

function mulberry32(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let rng = mulberry32(SEED);
const rand = (): number => rng();
const int = (min: number, max: number): number => Math.floor(rand() * (max - min + 1)) + min;
const chance = (probability: number): boolean => rand() < probability;

function pick<T>(items: readonly T[]): T {
  if (items.length === 0) throw new Error("pick() recebeu lista vazia");
  return items[Math.floor(rand() * items.length)] as T;
}

function shuffle<T>(items: T[]): T[] {
  for (let index = items.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(rand() * (index + 1));
    [items[index], items[swap]] = [items[swap] as T, items[index] as T];
  }
  return items;
}

function pickWeighted<T>(items: readonly T[], weight: (item: T) => number): T {
  const total = items.reduce((sum, item) => sum + weight(item), 0);
  let cursor = rand() * total;
  for (const item of items) {
    cursor -= weight(item);
    if (cursor <= 0) return item;
  }
  return items[items.length - 1] as T;
}

/* ------------------------------------------------------------------ */
/* Tipos internos                                                      */
/* ------------------------------------------------------------------ */

type Archetype = "high" | "mid" | "healthy";
type PaymentProfile = "on_time" | "one_late" | "delinquent";
type AssessmentProfile = "recent" | "overdue" | "none";

interface SeedStudent {
  id: string;
  orgId: string;
  unitId: string;
  name: string;
  email: string;
  phone: string;
  plan: PlanConfig;
  joinedAt: string;
  joinedDays: number;
  status: "active" | "cancelled";
  cancelledAt: string | null;
  cancelReason: string | null;
  archetype: Archetype;
  paymentProfile: PaymentProfile;
  assessmentProfile: AssessmentProfile;
  lastVisitOffset: number;
  scheduleChange: boolean;
  classes: ClassConfig[];
  attendanceBase: number;
}

interface SeedEnrollment {
  id: string;
  studentId: string;
  classId: string;
  startedAt: string;
  endedAt: string | null;
}

interface SeedSummary {
  org: string;
  ativos: number;
  high: number;
  mid: number;
  "churn %": number;
  "valor em risco": string;
  acoes: number;
}

function pickPlan(org: OrgConfig): PlanConfig {
  return pickWeighted(org.plans, (plan) => plan.weight);
}

function pickUnit(org: OrgConfig): string {
  if (org.units.length === 1) return org.units[0]!.id;
  return chance(0.55) ? org.units[0]!.id : org.units[1]!.id;
}

function pickModality(org: OrgConfig): string {
  const entries = Object.entries(org.primaryModalityWeights);
  return pickWeighted(entries, ([, weight]) => weight)[0];
}

function selectClasses(org: OrgConfig, unitId: string, count: number): { classes: ClassConfig[]; primary: string } {
  const modality = pickModality(org);
  const unitClasses = org.classes.filter((klass) => klass.unitId === unitId);
  const primaryCandidates = shuffle(unitClasses.filter((klass) => klass.modality === modality));
  const chosen: ClassConfig[] = [];

  const primaryTake = Math.min(
    primaryCandidates.length,
    org.segment === "escola" ? count : Math.max(1, Math.ceil(count / 2)),
  );
  chosen.push(...primaryCandidates.slice(0, primaryTake));

  if (chosen.length < count) {
    const rest = shuffle(unitClasses.filter((klass) => !chosen.includes(klass)));
    chosen.push(...rest.slice(0, count - chosen.length));
  }

  return { classes: chosen, primary: modality };
}

function randomJoinDays(): number {
  const roll = rand();
  if (roll < 0.12) return int(5, 89);
  if (roll < 0.3) return int(90, 180);
  if (roll < 0.58) return int(181, 365);
  return int(366, 1460);
}

function nameFor(): string {
  return faker.person.fullName();
}

function phoneFor(): string {
  return `(41) 9${String(int(1000, 9999))}-${String(int(1000, 9999))}`;
}

function emailFor(name: string, index: number): string {
  return `${slugify(name)}.${String(index).padStart(4, "0")}@exemplo.com.br`;
}

function pickCancelReason(org: OrgConfig): string {
  const reasons = org.cancelReasons;
  return pickWeighted(reasons, (item) => item.weight).reason;
}

/* ------------------------------------------------------------------ */
/* Geração de alunos / matrículas                                      */
/* ------------------------------------------------------------------ */

interface OrgBuild {
  students: SeedStudent[];
  enrollments: SeedEnrollment[];
  classEnrolled: Map<string, number>;
}

function buildOrgStudents(org: OrgConfig, reference: string): OrgBuild {
  const students: SeedStudent[] = [];
  const enrollments: SeedEnrollment[] = [];
  const classEnrolled = new Map<string, number>();
  let enrollmentCounter = 0;

  const total = org.activeTarget + org.cancelledTarget;
  for (let index = 0; index < total; index += 1) {
    const cancelled = index >= org.activeTarget;
    const studentNumber = index + 1;
    const unitId = pickUnit(org);
    const plan = pickPlan(org);
    const name = nameFor();

    let joinedDays: number;
    let cancelledAt: string | null = null;
    let cancelReason: string | null = null;
    let cancelOffset = 0;

    if (cancelled) {
      const cancelledIndex = index - org.activeTarget;
      if (cancelledIndex < org.cancelledLast30) cancelOffset = int(1, 30);
      else if (cancelledIndex < org.cancelledLast30 + Math.round(org.cancelledTarget * 0.2)) {
        cancelOffset = int(31, 60);
      } else cancelOffset = int(61, 180);

      cancelledAt = addDays(reference, -cancelOffset);
      joinedDays = cancelOffset + int(120, 900);
      cancelReason = pickCancelReason(org);
    } else {
      joinedDays = randomJoinDays();
    }

    const joinedAt = addDays(reference, -joinedDays);
    const classCount = int(org.enrollments[0], org.enrollments[1]);
    const selection = selectClasses(org, unitId, classCount);

    students.push({
      id: `stu_${org.key}_${String(studentNumber).padStart(4, "0")}`,
      orgId: org.id,
      unitId,
      name,
      email: emailFor(name, studentNumber),
      phone: phoneFor(),
      plan,
      joinedAt,
      joinedDays,
      status: cancelled ? "cancelled" : "active",
      cancelledAt,
      cancelReason,
      archetype: "healthy",
      paymentProfile: "on_time",
      assessmentProfile: "recent",
      lastVisitOffset: int(0, 6),
      scheduleChange: false,
      classes: selection.classes,
      attendanceBase: 0.94 + rand() * 0.06,
    });

    for (const klass of selection.classes) {
      enrollmentCounter += 1;
      enrollments.push({
        id: `enr_${org.key}_${String(enrollmentCounter).padStart(5, "0")}`,
        studentId: students[students.length - 1]!.id,
        classId: klass.id,
        startedAt: joinedAt,
        endedAt: cancelledAt,
      });
      if (!cancelled) classEnrolled.set(klass.id, (classEnrolled.get(klass.id) ?? 0) + 1);
    }
  }

  /* Arquétipos: só alunos com histórico suficiente entram nas coortes. */
  const eligible = students
    .map((student, index) => ({ student, index }))
    .filter(({ student }) => student.status === "active" && student.joinedDays >= 120)
    .map(({ index }) => index);
  const shuffled = shuffle([...eligible]);

  /*
   * Perfis nomeados. A fila precisa mostrar motivos diferentes: se todo aluno de
   * risco recebe o mesmo padrão (atraso + sumiço), o produto vira um relatório
   * único e o roteiro por motivo perde o sentido. Cada perfil produz um motivo
   * dominante distinto no motor de score.
   */
  type RiskProfile = "recency" | "frequency" | "payment" | "combo" | "lapsing";

  const highOrder = shuffled.slice(0, org.highCohort);
  const midOrder = shuffled.slice(org.highCohort, org.highCohort + org.midCohort);
  const profileByIndex = new Map<number, RiskProfile>();

  highOrder.forEach((index, position) => {
    const slot = position % 20;
    profileByIndex.set(index, slot < 10 ? "recency" : slot < 19 ? "frequency" : "combo");
  });
  midOrder.forEach((index, position) => {
    profileByIndex.set(index, position % 10 < 5 ? "payment" : "lapsing");
  });

  const applyProfile = (student: SeedStudent, profile: RiskProfile): void => {
    switch (profile) {
      case "recency":
        // Sumiu há um mês, mas segue pagando em dia: o motivo é a ausência.
        student.archetype = "high";
        student.lastVisitOffset = int(30, 38);
        student.paymentProfile = "on_time";
        student.assessmentProfile = "overdue";
        student.scheduleChange = false;
        break;
      case "frequency":
        // Vem cada vez menos e trocou de horário: o motivo é o ritmo, não a falta.
        student.archetype = "high";
        student.lastVisitOffset = int(17, 21);
        student.paymentProfile = "on_time";
        student.assessmentProfile = "overdue";
        student.scheduleChange = true;
        break;
      case "payment":
        // Continua frequentando, mas está devendo: sem queda de ritmo, o combo não dispara.
        student.archetype = "mid";
        student.lastVisitOffset = int(4, 7);
        student.paymentProfile = "delinquent";
        student.assessmentProfile = "overdue";
        student.scheduleChange = true;
        break;
      case "combo":
        // O caso clássico: parou de vir e parou de pagar. Raro, porém o mais grave.
        student.archetype = "high";
        student.lastVisitOffset = int(24, 30);
        student.paymentProfile = "delinquent";
        student.assessmentProfile = "overdue";
        student.scheduleChange = false;
        break;
      case "lapsing":
        // Esfriando devagar: frequência caindo, um atraso pontual.
        student.archetype = "mid";
        student.lastVisitOffset = int(11, 15);
        student.paymentProfile = chance(0.45) ? "one_late" : "on_time";
        student.assessmentProfile = "overdue";
        student.scheduleChange = false;
        break;
    }
  };

  for (let index = 0; index < students.length; index += 1) {
    const student = students[index]!;
    if (student.status !== "active") {
      student.paymentProfile = "on_time";
      student.assessmentProfile = "recent";
      continue;
    }

    const profile = profileByIndex.get(index);
    if (profile) {
      applyProfile(student, profile);
    } else {
      student.archetype = "healthy";
      student.paymentProfile = pickWeighted<PaymentProfile>(
        ["on_time", "one_late", "delinquent"],
        (value) => (value === "on_time" ? 0.933 : value === "one_late" ? 0.06 : 0.007),
      );
      student.assessmentProfile = pickWeighted<AssessmentProfile>(
        ["recent", "overdue", "none"],
        (value) => (value === "recent" ? 0.75 : value === "overdue" ? 0.2 : 0.05),
      );
      student.scheduleChange = student.joinedDays >= 90 && chance(0.02);
    }

    /* Troca de horário: matrícula antiga encerrada nos últimos 21 dias. */
    if (student.scheduleChange) {
      const alternates = shuffle(
        org.classes.filter(
          (klass) => klass.unitId === student.unitId && !student.classes.some((item) => item.id === klass.id),
        ),
      );
      const previous = alternates[0];
      const endedAt = addDays(reference, -int(5, 20));
      const startedAt = addDays(endedAt, -int(60, 180));
      if (previous && endedAt > student.joinedAt) {
        enrollmentCounter += 1;
        enrollments.push({
          id: `enr_${org.key}_${String(enrollmentCounter).padStart(5, "0")}`,
          studentId: student.id,
          classId: previous.id,
          startedAt: startedAt > student.joinedAt ? startedAt : student.joinedAt,
          endedAt,
        });
      }
    }
  }

  return { students, enrollments, classEnrolled };
}

/* ------------------------------------------------------------------ */
/* Presença                                                            */
/* ------------------------------------------------------------------ */

const WEEKDAY_FACTOR = [0.35, 1.0, 0.85, 1.05, 1.0, 0.8, 0.6];

function timeFactor(startTime: string): number {
  const hour = Number(startTime.slice(0, 2));
  if (hour < 12) return 0.82;
  if (hour < 17) return 0.9;
  return 1.0;
}

function fadeFactor(date: string, fadeStart: string, end: string): number {
  if (date <= fadeStart) return 1;
  const span = Math.max(1, diffDays(fadeStart, end));
  const progress = clamp(diffDays(fadeStart, date) / span, 0, 1);
  return 1 - 0.88 * progress;
}

function attendanceProbability(student: SeedStudent, klass: ClassConfig): number {
  const value = student.attendanceBase * timeFactor(klass.startTime) * (WEEKDAY_FACTOR[klass.weekday] ?? 0.8);
  return clamp(value, 0.08, 0.97);
}

/* ------------------------------------------------------------------ */
/* Seed principal                                                      */
/* ------------------------------------------------------------------ */

export function runSeed(options: { announce?: boolean } = {}): SeedSummary[] {
  const announce = options.announce ?? true;
  const startedAt = Date.now();
  const reference =
    process.env.SEED_DATE && isValidISODate(process.env.SEED_DATE)
      ? process.env.SEED_DATE
      : todayISO();
  const activeSeed = Number(process.env.SEED ?? SEED);
  const seedValue = Number.isFinite(activeSeed) ? activeSeed : SEED;

  // Reseta o PRNG a cada execução para o reseed via /admin ser idempotente.
  rng = mulberry32(seedValue);
  faker.seed(seedValue);
  resetDb();

  const db = getDb();
  const builds = new Map<string, OrgBuild>();
  const createdAt = nowISO();

  // Gera alunos e matrículas em memória (as capacidades finais dependem da ocupação).
  for (const org of ORGS) {
    builds.set(org.id, buildOrgStudents(org, reference));
  }

  inTransaction(() => {
    const insertOrg = db.prepare(
      "INSERT INTO organizations (id, name, segment, city, plan, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    );
    const insertUnit = db.prepare("INSERT INTO units (id, org_id, name, address) VALUES (?, ?, ?, ?)");
    const insertSettings = db.prepare(
      `INSERT INTO settings (org_id, weights_json, combo_multiplier, high_threshold, mid_threshold, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );
    const insertEmailSettings = db.prepare(
      `INSERT INTO email_settings
         (org_id, enabled, recipients_json, weekday, hour, timezone, last_sent_at, updated_at)
       VALUES (?, 1, ?, 1, 7, 'America/Sao_Paulo', NULL, ?)`,
    );
    const insertClass = db.prepare(
      `INSERT INTO classes
         (id, org_id, unit_id, name, modality, weekday, start_time, duration_min, capacity, instructor, level)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const insertStudent = db.prepare(
      `INSERT INTO students
         (id, org_id, unit_id, name, email, phone, plan_name, plan_value_cents, joined_at, status, cancelled_at, cancel_reason)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const insertEnrollment = db.prepare(
      "INSERT INTO enrollments (id, student_id, class_id, started_at, ended_at) VALUES (?, ?, ?, ?, ?)",
    );
    const insertTrainingPlan = db.prepare(
      `INSERT INTO training_plans
         (id, org_id, student_id, updated_at, status, instructor, started_at, next_review_at, prescribed_sessions_per_week)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );

    for (const org of ORGS) {
      const niche = NICHES[org.segment];
      insertOrg.run(org.id, org.name, org.segment, org.city, org.plan, addDays(reference, -1460));
      for (const unit of org.units) insertUnit.run(unit.id, org.id, unit.name, unit.address);
      insertSettings.run(
        org.id,
        JSON.stringify(niche.defaultWeights),
        niche.comboMultiplier,
        niche.defaultThresholds.high,
        niche.defaultThresholds.mid,
        createdAt,
      );
      insertEmailSettings.run(org.id, JSON.stringify(org.emailRecipients), createdAt);

      const build = builds.get(org.id)!;

      // Capacidade final: ~85-88% de ocupação, exceto duas turmas usadas para
      // demonstrar o módulo de ocupação (ocupação abaixo de 40%).
      const underfilled = new Set(["cls_acad_10", "cls_acad_25"]);
      const finalCapacity = new Map<string, number>();
      for (const klass of org.classes) {
        const enrolled = build.classEnrolled.get(klass.id) ?? 0;
        const target = underfilled.has(klass.id) ? 0.32 : 0.86;
        const needed = Math.ceil(enrolled / target / 5) * 5;
        finalCapacity.set(klass.id, Math.max(klass.capacity, needed));
      }

      for (const klass of org.classes) {
        insertClass.run(
          klass.id,
          org.id,
          klass.unitId,
          klass.name,
          klass.modality,
          klass.weekday,
          klass.startTime,
          klass.durationMin,
          finalCapacity.get(klass.id) ?? klass.capacity,
          klass.instructor,
          klass.level,
        );
      }

      for (const student of build.students) {
        insertStudent.run(
          student.id,
          student.orgId,
          student.unitId,
          student.name,
          student.email,
          student.phone,
          student.plan.name,
          student.plan.valueCents,
          student.joinedAt,
          student.status,
          student.cancelledAt,
          student.cancelReason,
        );

        if (student.status === "active" && chance(0.92)) {
          const days = chance(0.18) ? int(28, 75) : int(2, 20);
          const updatedAt = addDays(reference, -days);
          insertTrainingPlan.run(
            `trn_${student.id}`,
            org.id,
            student.id,
            updatedAt,
            days > 21 ? "stale" : "active",
            student.classes[0]?.instructor ?? "Equipe técnica",
            student.joinedAt,
            addDays(updatedAt, 90),
            int(2, 4),
          );
        }
      }

      for (const enrollment of build.enrollments) {
        insertEnrollment.run(
          enrollment.id,
          enrollment.studentId,
          enrollment.classId,
          enrollment.startedAt,
          enrollment.endedAt,
        );
      }
    }

  // Presença, pagamentos e avaliações no mesmo lote transacional, com prepared
  // statements reutilizados em todas as linhas.
  const insertAttendance = db.prepare(
    "INSERT INTO attendance (id, student_id, class_id, date, present) VALUES (?, ?, ?, ?, 1)",
  );
  const insertPayment = db.prepare(
    "INSERT INTO payments (id, org_id, student_id, due_date, paid_at, amount_cents, status) VALUES (?, ?, ?, ?, ?, ?, ?)",
  );
  const insertAssessment = db.prepare(
    "INSERT INTO assessments (id, org_id, student_id, date, type, professional, next_due_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
  );
  const windowStart = addDays(reference, -179);
  const dueDates = monthSequence(6, reference).map((month) => `${month.key}-05`);

  for (const org of ORGS) {
    const build = builds.get(org.id)!;
    let attendanceCounter = 0;

    for (const student of build.students) {
      const endDate =
        student.status === "cancelled" && student.cancelledAt
          ? student.cancelledAt
          : addDays(reference, -student.lastVisitOffset);
      const fadeStart = addDays(endDate, -28);

      for (const klass of student.classes) {
        const start = student.joinedAt > windowStart ? student.joinedAt : windowStart;
        if (start > endDate) continue;

        const probability = attendanceProbability(student, klass);
        const maxVisits = diffDays(start, endDate);
        for (let offset = 0; offset <= maxVisits; offset += 1) {
          const date = addDays(start, offset);
          if (weekdayIndex(date) !== klass.weekday) continue;
          const factor =
            student.status === "cancelled" || student.lastVisitOffset > 8
              ? fadeFactor(date, fadeStart, endDate)
              : 1;
          if (rand() > probability * factor) continue;
          attendanceCounter += 1;
          insertAttendance.run(
            `att_${org.key}_${String(attendanceCounter).padStart(7, "0")}`,
            student.id,
            klass.id,
            date,
          );
        }
      }

      /* Pagamentos */
      const relevantDueDates = dueDates.filter(
        (due) => due >= student.joinedAt && (!student.cancelledAt || due <= student.cancelledAt),
      );
      if (relevantDueDates.length > 0) {
        let lateIndex = -1;
        if (student.paymentProfile === "one_late") {
          lateIndex = int(0, relevantDueDates.length - 1);
        }
        const unpaid = student.paymentProfile === "delinquent" ? 2 : 0;
        const unpaidStart = Math.max(0, relevantDueDates.length - unpaid);

        relevantDueDates.forEach((due, dueIndex) => {
          if (student.paymentProfile === "delinquent" && dueIndex >= unpaidStart) {
            insertPayment.run(
              `pay_${student.id}_${dueIndex}`,
              org.id,
              student.id,
              due,
              null,
              student.plan.valueCents,
              "open",
            );
            return;
          }

          let paidAt: string;
          let status: "paid" | "late" = "paid";
          if (dueIndex === lateIndex) {
            paidAt = addDays(due, int(5, 18));
            status = "late";
          } else {
            paidAt = addDays(due, -int(0, 4));
          }

          insertPayment.run(
            `pay_${student.id}_${dueIndex}`,
            org.id,
            student.id,
            due,
            paidAt,
            student.plan.valueCents,
            status,
          );
        });
      }

      /* Avaliações */
      if (student.assessmentProfile !== "none") {
        const lastAssessment =
          student.assessmentProfile === "recent"
            ? addDays(reference, -int(10, 110))
            : addDays(reference, -int(130, 260));
        const firstAssessment = lastAssessment < student.joinedAt ? student.joinedAt : lastAssessment;
        insertAssessment.run(
          `asm_${student.id}_1`,
          org.id,
          student.id,
          firstAssessment,
          org.assessmentType,
          student.classes[0]?.instructor ?? "Equipe técnica",
          addDays(firstAssessment, 120),
        );

        const previous = addDays(firstAssessment, -int(160, 260));
        if (previous >= student.joinedAt) {
          insertAssessment.run(
            `asm_${student.id}_2`,
            org.id,
            student.id,
            previous,
            org.assessmentType,
            student.classes[0]?.instructor ?? "Equipe técnica",
            addDays(previous, 120),
          );
        }
      }
    }
  }

  }); // fecha a transação única dos inserts em massa

  // Dados fictícios dos módulos de operação (equipamentos, contratos, recebíveis).
  seedOperations(reference);

  // Motor de risco: grava o snapshot de hoje para as duas organizações.
  for (const org of ORGS) recomputeAll(org.id, reference);

  // Ações dos últimos 30 dias, ligadas ao snapshot recém-calculado.
  for (const org of ORGS) {
    const scoreRows = db
      .prepare(
        `SELECT rs.id, rs.student_id, rs.band, s.plan_value_cents
           FROM risk_scores rs JOIN students s ON s.id = rs.student_id
          WHERE rs.org_id = ? AND rs.snapshot_date = ? AND rs.band IN ('high', 'mid')`,
      )
      .all(org.id, reference) as unknown as {
      id: string;
      student_id: string;
      band: "high" | "mid";
      plan_value_cents: number;
    }[];

    const pool = scoreRows.length > 0 ? scoreRows : [];
    const actionTotal = 90;
    const outcomeDeck: string[] = [
      ...Array(23).fill("returned"),
      ...Array(27).fill("reached"),
      ...Array(18).fill("no_answer"),
      ...Array(9).fill("refused"),
      ...Array(13).fill("pending"),
    ];
    const kindDeck: string[] = shuffle([
      ...Array(40).fill("call"),
      ...Array(32).fill("whatsapp"),
      ...Array(18).fill("email"),
      ...Array(10).fill("visit"),
    ]);
    const notes = shuffle([...ACTION_NOTES]);

    inTransaction(() => {
      const insertAction = db.prepare(
        `INSERT INTO actions
           (id, org_id, student_id, risk_score_id, kind, outcome, note, created_by, created_at, returned_at, subject_type, subject_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'student', ?)`,
      );

      for (let index = 0; index < actionTotal; index += 1) {
        const target = pickWeighted(pool, (row) => (row.band === "high" ? 0.65 : 0.35));
        const date = addDays(reference, -int(0, 29));
        const createdAt = `${date}T${String(int(9, 19)).padStart(2, "0")}:${String(
          int(0, 59),
        ).padStart(2, "0")}:00.000Z`;
        const outcome = outcomeDeck[index] ?? "pending";
        const returnedAt =
          outcome === "returned"
            ? new Date(Date.parse(createdAt) + int(1, 48) * 3_600_000).toISOString()
            : null;
        const note = outcome === "pending" && chance(0.6) ? null : notes[index % notes.length] ?? null;

        insertAction.run(
          `act_${org.key}_${String(index + 1).padStart(3, "0")}`,
          org.id,
          target.student_id,
          target.id,
          kindDeck[index] ?? "call",
          outcome,
          note,
          pick(ACTION_AUTHORS),
          createdAt,
          returnedAt,
          target.student_id,
        );
      }

      db.prepare(
        `INSERT INTO imports
           (id, org_id, file_name, rows, inserted, updated, skipped, warnings_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        `imp_${org.key}_seed`,
        org.id,
        "alunos-exemplo.csv",
        8,
        3,
        5,
        0,
        "[]",
        `${addDays(reference, -2)}T14:20:00.000Z`,
      );
    });
  }

  const summaries = ORGS.map((org) => buildSummary(org, reference));

  if (announce) {
    const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1);
    console.log(`Seed ${seedValue} concluído em ${elapsed}s (referência ${reference}).`);
    console.table(summaries);
  }

  return summaries;
}

function buildSummary(org: OrgConfig, reference: string): SeedSummary {
  const db = getDb();
  const active = db
    .prepare("SELECT COUNT(*) AS total FROM students WHERE org_id = ? AND status = 'active'")
    .get(org.id) as unknown as { total: number };

  const snapshot = db
    .prepare(
      `SELECT
         SUM(CASE WHEN band = 'high' THEN 1 ELSE 0 END) AS high,
         SUM(CASE WHEN band = 'mid' THEN 1 ELSE 0 END) AS mid,
         SUM(CASE WHEN band IN ('high', 'mid') THEN value_at_risk_cents ELSE 0 END) AS value
       FROM risk_scores WHERE org_id = ? AND snapshot_date = ?`,
    )
    .get(org.id, reference) as unknown as { high: number | null; mid: number | null; value: number | null };

  const start = daysAgoISO(30, reference);
  const lost = db
    .prepare(
      `SELECT COUNT(*) AS total FROM students
        WHERE org_id = ? AND status = 'cancelled' AND cancelled_at >= ? AND cancelled_at <= ?`,
    )
    .get(org.id, start, reference) as unknown as { total: number };
  const atStart = db
    .prepare(
      `SELECT COUNT(*) AS total FROM students
        WHERE org_id = ? AND joined_at <= ? AND (cancelled_at IS NULL OR cancelled_at >= ?)`,
    )
    .get(org.id, start, start) as unknown as { total: number };

  const actions = db
    .prepare("SELECT COUNT(*) AS total FROM actions WHERE org_id = ? AND created_at >= ?")
    .get(org.id, `${start}T00:00:00.000Z`) as unknown as { total: number };

  const churn = Number(atStart?.total ?? 0) > 0
    ? Math.round((Number(lost?.total ?? 0) / Number(atStart?.total ?? 1)) * 1000) / 10
    : 0;
  const value = Number(snapshot?.value ?? 0);

  return {
    org: org.name,
    ativos: Number(active?.total ?? 0),
    high: Number(snapshot?.high ?? 0),
    mid: Number(snapshot?.mid ?? 0),
    "churn %": churn,
    "valor em risco": `R$ ${(value / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`,
    acoes: Number(actions?.total ?? 0),
  };
}

const invokedDirectly = process.argv[1]?.replace(/\\/g, "/").endsWith("db/seed.ts");
if (invokedDirectly) {
  try {
    runSeed();
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  }
}
