import type {
  ActionKind,
  ActionOutcome,
  ActionRecord,
  ChurnPoint,
  ClassRisk,
  DashboardResponse,
  MapResponse,
  ModalityRisk,
  OrgSummary,
  QueueItem,
  ReasonCode,
  RecoveryByKind,
  RecoveryByReason,
  RecoveryResponse,
  RecoveryWeek,
  Segment,
  SlotOccupancy,
  TenureBucket,
} from "../../../shared/contracts.js";
import { getDb } from "../db/client.js";
import {
  daysAgoISO,
  diffDays,
  monthSequence,
  todayISO,
  weekSequence,
  weekdayLabel,
  WEEKDAYS_SHORT,
} from "../lib/format.js";
import { latestSnapshotDate, listActionRecords, listQueueItems } from "./students.js";
import { nicheForSegment, type NicheConfig } from "../../../shared/niches.js";
import { resolveModules } from "../../../shared/modules.js";

interface OrgRow {
  id: string;
  name: string;
  segment: Segment;
  city: string;
  plan: "Essencial" | "Rede" | "Demonstração";
  modules_json: string | null;
}

function taglineFor(orgId: string, city: string, students: number): string {
  if (orgId === "acad-movimento") {
    return `Duas unidades em ${city}, ${students} alunos e a fila certa para segunda.`;
  }
  if (orgId === "idiomas-horizonte") {
    return `Escola de idiomas no Centro com ${students} alunos e turmas por nível.`;
  }
  return `${city} · ${students} alunos para reter`;
}

const REASON_LABELS: Record<ReasonCode, string> = {
  recency: "Sem aparecer",
  frequency_drop: "Queda de frequência",
  payment: "Mensalidade em aberto",
  tenure: "Pouco tempo de casa",
  schedule_change: "Mudança de horário",
  assessment: "Avaliação vencida",
  combo: "Risco combinado",
};

const KIND_LABELS: Record<ActionKind, string> = {
  call: "Ligação",
  whatsapp: "WhatsApp",
  email: "E-mail",
  visit: "Visita",
};

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function getOrgRow(orgId: string): OrgRow | null {
  const row = getDb()
    .prepare(
      "SELECT id, name, segment, city, plan, modules_json FROM organizations WHERE id = ?",
    )
    .get(orgId) as unknown as OrgRow | undefined;
  return row ?? null;
}

export function getOrgSummary(orgId: string): OrgSummary {
  const db = getDb();
  const org = getOrgRow(orgId);
  if (!org) throw new Error(`Organização ${orgId} não encontrada`);

  const unitsRow = db
    .prepare("SELECT COUNT(*) AS total FROM units WHERE org_id = ?")
    .get(orgId) as unknown as { total: number };
  const studentsRow = db
    .prepare("SELECT COUNT(*) AS total FROM students WHERE org_id = ? AND status = 'active'")
    .get(orgId) as unknown as { total: number };
  const units = Number(unitsRow?.total ?? 0);
  const niche = nicheForSegment(org.segment);

  return {
    id: org.id,
    name: org.name,
    segmentLabel: niche.segmentLabel,
    segment: org.segment,
    city: org.city,
    plan: org.plan,
    monthlyFeeCents: monthlyFeeFor(org.plan, units, niche),
    units,
    students: Number(studentsRow?.total ?? 0),
    modules: resolveModules(org.plan, org.modules_json),
    tagline: taglineFor(org.id, org.city, Number(studentsRow?.total ?? 0)),
  };
}

/** Preço público do Farol. `Demonstração` é 0 para não poluir métricas de retorno. */
export function monthlyFeeFor(
  plan: "Essencial" | "Rede" | "Demonstração",
  units: number,
  niche: NicheConfig = nicheForSegment("academia"),
): number {
  if (plan === "Rede") return niche.pricing.networkPerUnitCents * Math.max(1, units);
  if (plan === "Essencial") return niche.pricing.essentialCents;
  return 0;
}

export function benchmarkFor(segment: Segment): number {
  return nicheForSegment(segment).benchmarkChurnPct;
}

interface SnapshotCounts {
  high: number;
  mid: number;
  valueAtRiskCents: number;
}

function snapshotCounts(orgId: string, snapshotDate: string | null): SnapshotCounts {
  if (!snapshotDate) return { high: 0, mid: 0, valueAtRiskCents: 0 };
  const row = getDb()
    .prepare(
      `SELECT
         SUM(CASE WHEN band = 'high' THEN 1 ELSE 0 END) AS high,
         SUM(CASE WHEN band = 'mid' THEN 1 ELSE 0 END) AS mid,
         SUM(CASE WHEN band IN ('high', 'mid') THEN value_at_risk_cents ELSE 0 END) AS value_at_risk
       FROM risk_scores
       WHERE org_id = ? AND snapshot_date = ?`,
    )
    .get(orgId, snapshotDate) as unknown as {
    high: number | null;
    mid: number | null;
    value_at_risk: number | null;
  };

  return {
    high: Number(row?.high ?? 0),
    mid: Number(row?.mid ?? 0),
    valueAtRiskCents: Number(row?.value_at_risk ?? 0),
  };
}

interface ChurnWindow {
  lost: number;
  activeAtStart: number;
  pct: number;
}

function churnWindow(orgId: string, startISO: string, endISO: string): ChurnWindow {
  const db = getDb();
  const lostRow = db
    .prepare(
      `SELECT COUNT(*) AS total FROM students
        WHERE org_id = ? AND status = 'cancelled' AND cancelled_at >= ? AND cancelled_at <= ?`,
    )
    .get(orgId, startISO, endISO) as unknown as { total: number };
  const startRow = db
    .prepare(
      `SELECT COUNT(*) AS total FROM students
        WHERE org_id = ? AND joined_at <= ? AND (cancelled_at IS NULL OR cancelled_at >= ?)`,
    )
    .get(orgId, startISO, startISO) as unknown as { total: number };

  const lost = Number(lostRow?.total ?? 0);
  const activeAtStart = Number(startRow?.total ?? 0);
  return {
    lost,
    activeAtStart,
    pct: activeAtStart > 0 ? round1((lost / activeAtStart) * 100) : 0,
  };
}

export function churnSeries(orgId: string, count = 6): ChurnPoint[] {
  return monthSequence(count).map((month) => {
    const window = churnWindow(orgId, month.start, month.end);
    return {
      month: month.key,
      label: month.label,
      churnPct: window.pct,
      lost: window.lost,
    };
  });
}

interface ClassRiskRow {
  id: string;
  name: string;
  modality: string;
  weekday: number;
  start_time: string;
  instructor: string;
  capacity: number;
  enrolled: number;
  cancelled_students: number;
  ever_enrolled: number;
  high_risk: number;
}

function classRiskRows(orgId: string, snapshotDate: string | null, limit?: number): ClassRisk[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT c.id, c.name, c.modality, c.weekday, c.start_time, c.instructor, c.capacity,
              (SELECT COUNT(*) FROM enrollments e WHERE e.class_id = c.id AND e.ended_at IS NULL) AS enrolled,
              (SELECT COUNT(DISTINCT e.student_id) FROM enrollments e WHERE e.class_id = c.id) AS ever_enrolled,
              (SELECT COUNT(DISTINCT e.student_id)
                 FROM enrollments e JOIN students s ON s.id = e.student_id
                WHERE e.class_id = c.id AND s.status = 'cancelled') AS cancelled_students,
              (SELECT COUNT(DISTINCT e.student_id)
                 FROM enrollments e JOIN risk_scores rs ON rs.student_id = e.student_id
                WHERE e.class_id = c.id AND e.ended_at IS NULL
                  AND rs.org_id = ? AND rs.snapshot_date = ? AND rs.band = 'high') AS high_risk
         FROM classes c
        WHERE c.org_id = ?
        ORDER BY high_risk DESC, enrolled DESC, c.weekday ASC, c.start_time ASC
        ${limit ? "LIMIT ?" : ""}`,
    )
    .all(...(limit ? [orgId, snapshotDate, orgId, limit] : [orgId, snapshotDate, orgId])) as unknown as ClassRiskRow[];

  return rows.map((row) => {
    const enrolled = Number(row.enrolled);
    const ever = Number(row.ever_enrolled);
    const cancelled = Number(row.cancelled_students);
    return {
      id: row.id,
      name: row.name,
      modality: row.modality,
      weekdayLabel: weekdayLabel(row.weekday, true),
      startTime: row.start_time,
      instructor: row.instructor,
      enrolled,
      capacity: row.capacity,
      occupancyPct: row.capacity > 0 ? Math.round((enrolled / row.capacity) * 100) : 0,
      highRisk: Number(row.high_risk),
      churnPct: ever > 0 ? round1((cancelled / ever) * 100) : 0,
    };
  });
}

function lastImport(orgId: string): DashboardResponse["lastImport"] {
  const row = getDb()
    .prepare(
      "SELECT file_name, rows, created_at FROM imports WHERE org_id = ? ORDER BY created_at DESC LIMIT 1",
    )
    .get(orgId) as unknown as { file_name: string; rows: number; created_at: string } | undefined;
  if (!row) return null;
  return { fileName: row.file_name, rows: Number(row.rows), createdAt: row.created_at };
}

function actionsThisWeek(orgId: string): number {
  const row = getDb()
    .prepare("SELECT COUNT(*) AS total FROM actions WHERE org_id = ? AND created_at >= ?")
    .get(orgId, `${daysAgoISO(7)}T00:00:00.000Z`) as unknown as { total: number };
  return Number(row?.total ?? 0);
}

function actionsTarget(orgId: string, snapshotDate: string | null): number {
  if (!snapshotDate) return 5;
  const days = Math.max(0, diffDays(snapshotDate, todayISO()));
  const weeks = Math.max(1, Math.ceil(days / 7));
  return weeks * 5;
}

interface RecoveryRow {
  outcome: ActionOutcome;
  kind: ActionKind;
  created_at: string;
  student_id: string;
  plan_value_cents: number;
  reasons_json: string | null;
}

function recoveryRows(orgId: string, days: number): RecoveryRow[] {
  return getDb()
    .prepare(
      `SELECT a.outcome, a.kind, a.created_at, a.student_id, s.plan_value_cents, rs.reasons_json
         FROM actions a
         JOIN students s ON s.id = a.student_id
         LEFT JOIN risk_scores rs ON rs.id = a.risk_score_id
        WHERE a.org_id = ? AND a.created_at >= ?
        ORDER BY a.created_at DESC`,
    )
    .all(orgId, `${daysAgoISO(days)}T00:00:00.000Z`) as unknown as RecoveryRow[];
}

function topReasonCode(reasonsJson: string | null): ReasonCode | null {
  if (!reasonsJson) return null;
  try {
    const parsed = JSON.parse(reasonsJson) as { topCode?: ReasonCode };
    return parsed.topCode ?? null;
  } catch {
    return null;
  }
}

/**
 * A fila do dia mistura motivos: no máximo 2 casos por motivo dominante.
 * Sem essa regra, oito "sem aparecer" idênticos ocupam a tela e o gestor repete
 * o mesmo script o dia inteiro, enquanto o caso combinado (mais grave) fica fora.
 */
function diversifyQueue(items: QueueItem[], limit: number): QueueItem[] {
  const perCode = new Map<string, number>();
  const picked: QueueItem[] = [];
  const overflow: QueueItem[] = [];

  for (const item of items) {
    if (picked.length >= limit) break;
    const code = item.topReason.code;
    const used = perCode.get(code) ?? 0;
    if (used >= 2) {
      overflow.push(item);
      continue;
    }
    perCode.set(code, used + 1);
    picked.push(item);
  }

  for (const item of overflow) {
    if (picked.length >= limit) break;
    picked.push(item);
  }

  return picked.slice(0, limit);
}

export function getDashboard(orgId: string): DashboardResponse {
  const db = getDb();
  const org = getOrgSummary(orgId);
  const snapshotDate = latestSnapshotDate(orgId);
  const counts = snapshotCounts(orgId, snapshotDate);

  const activeRow = db
    .prepare("SELECT COUNT(*) AS total FROM students WHERE org_id = ? AND status = 'active'")
    .get(orgId) as unknown as { total: number };

  const recoveredRow = db
    .prepare(
      `SELECT COUNT(DISTINCT a.student_id) AS total
         FROM actions a
        WHERE a.org_id = ? AND a.outcome = 'returned' AND a.created_at >= ?`,
    )
    .get(orgId, `${daysAgoISO(30)}T00:00:00.000Z`) as unknown as { total: number };

  const recoveredValueRow = db
    .prepare(
      `SELECT COALESCE(SUM(s.plan_value_cents), 0) AS total
         FROM (SELECT DISTINCT a.student_id
                 FROM actions a
                WHERE a.org_id = ? AND a.outcome = 'returned' AND a.created_at >= ?) r
         JOIN students s ON s.id = r.student_id`,
    )
    .get(orgId, `${daysAgoISO(30)}T00:00:00.000Z`) as unknown as { total: number };

  const current = churnWindow(orgId, daysAgoISO(30), todayISO());
  const previous = churnWindow(orgId, daysAgoISO(60), daysAgoISO(31));

  return {
    org,
    snapshotDate: snapshotDate ?? todayISO(),
    stats: {
      activeStudents: Number(activeRow?.total ?? 0),
      highRisk: counts.high,
      midRisk: counts.mid,
      valueAtRiskCents: counts.valueAtRiskCents,
      recovered30d: Number(recoveredRow?.total ?? 0),
      recoveredValue30dCents: Number(recoveredValueRow?.total ?? 0),
      churnPct: current.pct,
      churnPrevPct: previous.pct,
      benchmarkChurnPct: benchmarkFor(org.segment),
      actionsThisWeek: actionsThisWeek(orgId),
      actionsTarget: actionsTarget(orgId, snapshotDate),
    },
    queue: diversifyQueue(listQueueItems(orgId, { bands: ["high", "mid"], limit: 40 }).items, 8),
    churnSeries: churnSeries(orgId),
    topClasses: classRiskRows(orgId, snapshotDate, 6),
    lastImport: lastImport(orgId),
  };
}

interface ModalityRow {
  label: string;
  students: number;
  cancelled: number;
}

function byModality(orgId: string): ModalityRisk[] {
  const rows = getDb()
    .prepare(
      `WITH primary_modality AS (
         SELECT e.student_id, c.modality,
                ROW_NUMBER() OVER (
                  PARTITION BY e.student_id
                  ORDER BY CASE WHEN e.ended_at IS NULL THEN 0 ELSE 1 END, e.started_at ASC
                ) AS rn
           FROM enrollments e
           JOIN classes c ON c.id = e.class_id
          WHERE c.org_id = ?
       )
       SELECT pm.modality AS label,
              COUNT(*) AS students,
              SUM(CASE WHEN s.status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled
         FROM primary_modality pm
         JOIN students s ON s.id = pm.student_id
        WHERE pm.rn = 1
        GROUP BY pm.modality
       HAVING COUNT(*) >= 15
        ORDER BY students DESC`,
    )
    .all(orgId) as unknown as ModalityRow[];

  return rows.map((row) => ({
    label: row.label,
    students: Number(row.students),
    churnPct: Number(row.students) > 0 ? round1((Number(row.cancelled) / Number(row.students)) * 100) : 0,
  }));
}

interface StudentTenureRow {
  joined_at: string;
  status: "active" | "cancelled";
  cancelled_at: string | null;
}

function byTenure(orgId: string): TenureBucket[] {
  const rows = getDb()
    .prepare("SELECT joined_at, status, cancelled_at FROM students WHERE org_id = ?")
    .all(orgId) as unknown as StudentTenureRow[];

  const buckets = [
    { label: "0–90 dias", min: 0, max: 90 },
    { label: "91–180 dias", min: 91, max: 180 },
    { label: "181–365 dias", min: 181, max: 365 },
    { label: "365+ dias", min: 366, max: Number.POSITIVE_INFINITY },
  ].map((bucket) => ({ ...bucket, students: 0, cancelled: 0 }));

  for (const row of rows) {
    const reference = row.status === "cancelled" && row.cancelled_at ? row.cancelled_at : todayISO();
    const days = Math.max(0, diffDays(row.joined_at, reference));
    const bucket = buckets.find((item) => days >= item.min && days <= item.max);
    if (!bucket) continue;
    bucket.students += 1;
    if (row.status === "cancelled") bucket.cancelled += 1;
  }

  return buckets.map((bucket) => ({
    label: bucket.label,
    students: bucket.students,
    churnPct: bucket.students > 0 ? round1((bucket.cancelled / bucket.students) * 100) : 0,
  }));
}

function bySlot(classes: ClassRisk[]): SlotOccupancy[] {
  const slots = new Map<string, SlotOccupancy>();

  for (const klass of classes) {
    const weekday = WEEKDAYS_SHORT.findIndex((short) => short === klass.weekdayLabel);
    const hour = Number(klass.startTime.slice(0, 2));
    const key = `${weekday}-${hour}`;
    const existing = slots.get(key);

    if (existing) {
      existing.capacity += klass.capacity;
      existing.enrolled += klass.enrolled;
      existing.highRisk += klass.highRisk;
    } else {
      slots.set(key, {
        label: `${klass.weekdayLabel} ${hour}h`,
        weekday,
        hour,
        capacity: klass.capacity,
        enrolled: klass.enrolled,
        occupancyPct: 0,
        highRisk: klass.highRisk,
      });
    }
  }

  return [...slots.values()]
    .map((slot) => ({
      ...slot,
      occupancyPct: slot.capacity > 0 ? Math.round((slot.enrolled / slot.capacity) * 100) : 0,
    }))
    .sort((a, b) => a.weekday - b.weekday || a.hour - b.hour);
}

export function getMapAnalytics(orgId: string): MapResponse {
  const org = getOrgSummary(orgId);
  const snapshotDate = latestSnapshotDate(orgId);
  const classes = classRiskRows(orgId, snapshotDate);
  const current = churnWindow(orgId, daysAgoISO(30), todayISO());

  const totalCapacity = classes.reduce((sum, item) => sum + item.capacity, 0);
  const totalEnrolled = classes.reduce((sum, item) => sum + item.enrolled, 0);
  const emptySeats = classes.reduce((sum, item) => sum + Math.max(0, item.capacity - item.enrolled), 0);

  return {
    org,
    snapshotDate: snapshotDate ?? todayISO(),
    churnSeries: churnSeries(orgId),
    byModality: byModality(orgId),
    byTenure: byTenure(orgId),
    bySlot: bySlot(classes),
    classes,
    totals: {
      churnPct: current.pct,
      benchmarkChurnPct: benchmarkFor(org.segment),
      avgOccupancyPct: totalCapacity > 0 ? Math.round((totalEnrolled / totalCapacity) * 100) : 0,
      emptySeats,
    },
  };
}

export function getRecoveryAnalytics(orgId: string, days = 30): RecoveryResponse {
  const org = getOrgSummary(orgId);
  const rows = recoveryRows(orgId, days);

  const contactedIds = new Set(rows.map((row) => row.student_id));
  const returnedIds = new Set(
    rows.filter((row) => row.outcome === "returned").map((row) => row.student_id),
  );

  const recoveredValueCents = [...returnedIds].reduce((sum, studentId) => {
    const row = rows.find((item) => item.student_id === studentId);
    return sum + Number(row?.plan_value_cents ?? 0);
  }, 0);

  const uniqueByOutcome = (outcome: ActionOutcome): number =>
    new Set(rows.filter((row) => row.outcome === outcome).map((row) => row.student_id)).size;

  const weeks = weekSequence(days);
  const series: RecoveryWeek[] = weeks.map((week) => {
    const inWeek = rows.filter((row) => {
      const date = row.created_at.slice(0, 10);
      return date >= week.start && date <= week.end;
    });
    return {
      label: week.label,
      contacted: new Set(inWeek.map((row) => row.student_id)).size,
      returned: new Set(
        inWeek.filter((row) => row.outcome === "returned").map((row) => row.student_id),
      ).size,
    };
  });

  const reasonMap = new Map<string, { contacted: Set<string>; returned: Set<string> }>();
  for (const row of rows) {
    const code = topReasonCode(row.reasons_json);
    const label = code ? REASON_LABELS[code] : "Sem motivo registrado";
    const bucket = reasonMap.get(label) ?? { contacted: new Set<string>(), returned: new Set<string>() };
    bucket.contacted.add(row.student_id);
    if (row.outcome === "returned") bucket.returned.add(row.student_id);
    reasonMap.set(label, bucket);
  }

  const byReason: RecoveryByReason[] = [...reasonMap.entries()]
    .map(([label, value]) => ({
      label,
      contacted: value.contacted.size,
      returned: value.returned.size,
      conversionPct:
        value.contacted.size > 0 ? round1((value.returned.size / value.contacted.size) * 100) : 0,
    }))
    .sort((a, b) => b.contacted - a.contacted);

  const kindMap = new Map<ActionKind, { contacted: Set<string>; returned: Set<string> }>();
  for (const row of rows) {
    const bucket = kindMap.get(row.kind) ?? { contacted: new Set<string>(), returned: new Set<string>() };
    bucket.contacted.add(row.student_id);
    if (row.outcome === "returned") bucket.returned.add(row.student_id);
    kindMap.set(row.kind, bucket);
  }

  const byKind: RecoveryByKind[] = [...kindMap.entries()]
    .map(([kind, value]) => ({
      kind,
      label: KIND_LABELS[kind],
      contacted: value.contacted.size,
      returned: value.returned.size,
      conversionPct:
        value.contacted.size > 0 ? round1((value.returned.size / value.contacted.size) * 100) : 0,
    }))
    .sort((a, b) => b.contacted - a.contacted);

  const planCostCents = Math.round(org.monthlyFeeCents * (days / 30));
  const paybackMultiple =
    planCostCents > 0 ? round1(recoveredValueCents / planCostCents) : 0;

  return {
    org,
    periodDays: days,
    contacted: contactedIds.size,
    returned: returnedIds.size,
    refused: uniqueByOutcome("refused"),
    noAnswer: uniqueByOutcome("no_answer"),
    pending: uniqueByOutcome("pending"),
    recoveredValueCents,
    conversionPct:
      contactedIds.size > 0 ? round1((returnedIds.size / contactedIds.size) * 100) : 0,
    planMonthlyFeeCents: org.monthlyFeeCents,
    planCostCents,
    paybackMultiple,
    netValueCents: recoveredValueCents - planCostCents,
    series,
    byReason,
    byKind,
    recent: listActionRecords(orgId, days).slice(0, 10) as ActionRecord[],
  };
}
