import type {
  OrgSummary,
  Problem,
  ProblemAction,
  ProblemCenterResponse,
  ProblemConfidence,
  ProblemEvidence,
  ProblemSummary,
  ProblemType,
  QueueItem,
} from "../../../shared/contracts.js";
import { getDb } from "../db/client.js";
import {
  addDays,
  formatBRL,
  formatDateBR,
  todayISO,
} from "../lib/format.js";
import { getOrgSummary } from "./analytics.js";
import { listQueueItems } from "./students.js";

const TYPE_LABELS: Record<ProblemType, string> = {
  churn: "Risco de evasão",
  payment: "Risco de inadimplência",
  training: "Treino desatualizado",
  compound: "Risco composto",
};

interface PaymentSignal {
  studentId: string;
  count: number;
  oldest: string;
  totalCents: number;
}

interface TrainingSignal {
  studentId: string;
  updatedAt: string | null;
  status: "active" | "stale" | "missing";
  instructor: string | null;
}

interface CandidateStudent {
  id: string;
  name: string;
  planValueCents: number;
  unitName: string;
}

interface CandidatePayment extends CandidateStudent, PaymentSignal {}
interface CandidateTraining extends CandidateStudent, TrainingSignal {}

function placeholders(count: number): string {
  return Array.from({ length: count }, () => "?").join(", ");
}

function daysBetween(iso: string, reference = todayISO()): number {
  const [year, month, day] = iso.slice(0, 10).split("-").map(Number);
  const [refYear, refMonth, refDay] = reference.split("-").map(Number);
  const then = Date.UTC(year, month - 1, day);
  const now = Date.UTC(refYear, refMonth - 1, refDay);
  return Math.max(0, Math.round((now - then) / 86_400_000));
}

function windowLabel(days: number): string {
  return `Próximos ${days} ${days === 1 ? "dia" : "dias"}`;
}

function confidenceFor(signals: number, churnBand?: "high" | "mid" | "low"): ProblemConfidence {
  if (signals >= 2) return "high";
  if (churnBand === "high") return "high";
  if (churnBand === "mid") return "medium";
  return "medium";
}

function problemActions(
  student: QueueItem | null,
  types: Set<ProblemType>,
  training?: TrainingSignal | null,
): ProblemAction[] {
  const actions: ProblemAction[] = [];
  const owner = student?.instructor ?? "Coordenação";
  const reference = todayISO();

  if (types.has("churn") && student) {
    actions.push({
      title: student.outreach.nextStep,
      owner: "Gestor",
      dueAt: addDays(reference, 2),
      kind: "contact",
    });
  }

  if (types.has("payment")) {
    actions.push({
      title: "Negociar acordo de pagamento com data realista",
      owner: "Financeiro",
      dueAt: addDays(reference, 2),
      kind: "payment",
    });
    actions.push({
      title: "Confirmar pagamento ou renegociação",
      owner: "Financeiro",
      dueAt: addDays(reference, 7),
      kind: "payment",
    });
  }

  if (types.has("training")) {
    actions.push({
      title: `Revisar treino com ${training?.instructor ?? owner}`,
      owner: owner,
      dueAt: addDays(reference, 2),
      kind: "training",
    });
    actions.push({
      title: "Dar feedback de progresso ao aluno",
      owner: owner,
      dueAt: addDays(reference, 5),
      kind: "training",
    });
  }

  if (types.has("compound") && student) {
    actions.push({
      title: "Fazer uma conversa única resolvendo os sinais combinados",
      owner: "Gestor",
      dueAt: addDays(reference, 1),
      kind: "review",
    });
  }

  const seen = new Set<string>();
  return actions.filter((action) => {
    const key = `${action.kind}:${action.title}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 4);
}

function baseProblem(input: {
  studentId: string;
  studentName: string;
  student: QueueItem | null;
  types: Set<ProblemType>;
  evidence: ProblemEvidence[];
  impactCents: number;
  days: number;
  churnBand?: "high" | "mid" | "low";
  title: string;
  summary: string;
  training?: TrainingSignal | null;
}): Problem {
  const types = [...input.types];
  const primary: ProblemType =
    types.length > 1 ? "compound" : (types[0] ?? "churn");
  const windowDays = primary === "compound" ? Math.min(input.days, 7) : input.days;
  const reference = todayISO();

  return {
    id: `prb_${input.studentId}`,
    type: primary,
    typeLabel: TYPE_LABELS[primary],
    subject: {
      kind: "student",
      id: input.studentId,
      label: input.studentName,
    },
    title: input.title,
    summary: input.summary,
    predictedWindow: {
      label: windowLabel(windowDays),
      start: reference,
      end: addDays(reference, windowDays),
      days: windowDays,
    },
    confidence: confidenceFor(types.length, input.churnBand),
    impactCents: input.impactCents,
    evidence: input.evidence.slice(0, 6),
    actions: problemActions(input.student, input.types, input.training),
    status: windowDays <= 30 ? "open" : "monitoring",
    studentId: input.studentId,
    signals: [...input.types],
    student: input.student,
  };
}

function paymentEvidence(signal: PaymentSignal): ProblemEvidence {
  return {
    code: "payment_open",
    label: "Mensalidade em aberto",
    detail: `${signal.count} ${signal.count === 1 ? "parcela" : "parcelas"} · ${formatBRL(
      signal.totalCents,
    )} · desde ${formatDateBR(signal.oldest)}`,
  };
}

function trainingEvidence(signal: TrainingSignal): ProblemEvidence {
  if (signal.status === "missing" || !signal.updatedAt) {
    return {
      code: "training_missing",
      label: "Sem treino ativo",
      detail: "Nenhuma planilha de treino registrada para o aluno",
    };
  }
  const days = daysBetween(signal.updatedAt);
  return {
    code: "training_stale",
    label: "Treino desatualizado",
    detail: `Última atualização há ${days} dias · ${signal.instructor ?? "sem responsável"}`,
  };
}

function trainingDays(signal: TrainingSignal): number {
  if (signal.status === "missing" || !signal.updatedAt) return 7;
  return Math.max(7, Math.min(45, daysBetween(signal.updatedAt)));
}

function trainingTitle(name: string, signal: TrainingSignal): string {
  if (signal.status === "missing" || !signal.updatedAt) {
    return `${name} está sem treino ativo`;
  }
  return `Treino de ${name} está vencido há ${daysBetween(signal.updatedAt)} dias`;
}

/* ------------------------------------------------------------------ */
/* Consultas                                                           */
/* ------------------------------------------------------------------ */

function paymentSignalsFor(studentIds: string[]): Map<string, PaymentSignal> {
  const map = new Map<string, PaymentSignal>();
  if (studentIds.length === 0) return map;

  const rows = getDb()
    .prepare(
      `SELECT student_id, COUNT(*) AS total, MIN(due_date) AS oldest,
              COALESCE(SUM(amount_cents), 0) AS amount
         FROM payments
        WHERE paid_at IS NULL AND due_date < ? AND student_id IN (${placeholders(studentIds.length)})
        GROUP BY student_id`,
    )
    .all(todayISO(), ...studentIds) as unknown as {
    student_id: string;
    total: number;
    oldest: string;
    amount: number;
  }[];

  for (const row of rows) {
    map.set(row.student_id, {
      studentId: row.student_id,
      count: Number(row.total),
      oldest: row.oldest,
      totalCents: Number(row.amount),
    });
  }
  return map;
}

function trainingSignalsFor(studentIds: string[]): Map<string, TrainingSignal> {
  const map = new Map<string, TrainingSignal>();
  if (studentIds.length === 0) return map;

  const rows = getDb()
    .prepare(
      `SELECT student_id, updated_at, status, instructor
         FROM training_plans
        WHERE student_id IN (${placeholders(studentIds.length)})`,
    )
    .all(...studentIds) as unknown as {
    student_id: string;
    updated_at: string;
    status: "active" | "stale";
    instructor: string;
  }[];

  const cutoff = addDays(todayISO(), -21);
  for (const row of rows) {
    const active = row.status === "active" && row.updated_at >= cutoff;
    if (active) continue;
    map.set(row.student_id, {
      studentId: row.student_id,
      updatedAt: row.updated_at,
      status: "stale",
      instructor: row.instructor,
    });
  }
  return map;
}

function paymentCandidates(orgId: string, limit: number): CandidatePayment[] {
  return getDb()
    .prepare(
      `SELECT s.id AS studentId, s.id, s.name, s.plan_value_cents AS planValueCents,
              u.name AS unitName, COUNT(p.id) AS count, MIN(p.due_date) AS oldest,
              COALESCE(SUM(p.amount_cents), 0) AS totalCents
         FROM payments p
         JOIN students s ON s.id = p.student_id
         JOIN units u ON u.id = s.unit_id
        WHERE s.org_id = ? AND s.status = 'active'
          AND p.paid_at IS NULL AND p.due_date < ?
        GROUP BY s.id
        ORDER BY totalCents DESC, oldest ASC
        LIMIT ?`,
    )
    .all(orgId, todayISO(), limit) as unknown as CandidatePayment[];
}

function trainingCandidates(orgId: string, limit: number): CandidateTraining[] {
  return getDb()
    .prepare(
      `SELECT s.id AS studentId, s.id, s.name, s.plan_value_cents AS planValueCents,
              u.name AS unitName, t.updated_at AS updatedAt,
              COALESCE(t.status, 'missing') AS status, t.instructor AS instructor
         FROM students s
         JOIN units u ON u.id = s.unit_id
         LEFT JOIN training_plans t ON t.student_id = s.id
        WHERE s.org_id = ? AND s.status = 'active'
          AND (t.id IS NULL OR t.status = 'stale' OR t.updated_at < ?)
        ORDER BY CASE WHEN t.id IS NULL THEN 0 ELSE 1 END, t.updated_at ASC
        LIMIT ?`,
    )
    .all(orgId, addDays(todayISO(), -21), limit) as unknown as CandidateTraining[];
}

/* ------------------------------------------------------------------ */
/* Montagem                                                            */
/* ------------------------------------------------------------------ */

function priorityOf(problem: Problem): number {
  const confidence =
    problem.confidence === "high" ? 3 : problem.confidence === "medium" ? 2 : 1;
  return problem.impactCents * (1 + confidence / 10) - problem.predictedWindow.days * 100;
}

/**
 * A fila não pode ser só evasão. Reserva espaço para inadimplência e treino,
 * que são problemas operacionais com outra ação e outro dono.
 */
function diversifyProblems(
  problems: Problem[],
  horizonDays: number,
  limit = 24,
): Problem[] {
  const sorted = [...problems].sort((a, b) => priorityOf(b) - priorityOf(a));
  const now = sorted.filter((problem) => problem.predictedWindow.days <= 7);
  const mid = sorted.filter(
    (problem) => problem.predictedWindow.days > 7 && problem.predictedWindow.days <= 30,
  );
  const late = sorted.filter(
    (problem) => problem.predictedWindow.days > 30 && problem.predictedWindow.days <= 90,
  );

  const picked = new Map<string, Problem>();
  const add = (items: Problem[], count: number): void => {
    let added = 0;
    for (const item of items) {
      if (picked.size >= limit || added >= count) break;
      if (picked.has(item.id)) continue;
      picked.set(item.id, item);
      added += 1;
    }
  };

  if (horizonDays <= 7) {
    add(now, limit);
  } else if (horizonDays <= 30) {
    add(now, 14);
    add(mid, 10);
  } else {
    add(now, 8);
    add(mid, 8);
    add(late, 8);
  }

  // Garante que inadimplência e treino não desapareçam atrás da evasão.
  for (const type of ["payment", "training"] as const) {
    const current = [...picked.values()].filter((problem) => problem.type === type).length;
    if (current < 4) {
      add(
        sorted.filter((problem) => problem.type === type),
        4 - current,
      );
    }
  }

  add(sorted, limit);

  return [...picked.values()]
    .sort((a, b) => priorityOf(b) - priorityOf(a))
    .slice(0, limit);
}

export function getProblemCenter(
  orgId: string,
  horizonDays = 7,
): ProblemCenterResponse {
  const org = getOrgSummary(orgId);
  const queue = listQueueItems(orgId, { bands: ["high", "mid"], limit: 500 }).items;
  const queueIds = queue.map((item) => item.id);
  const paymentMap = paymentSignalsFor(queueIds);
  const trainingMap = trainingSignalsFor(queueIds);

  const problems = new Map<string, Problem>();

  for (const student of queue) {
    const payment = paymentMap.get(student.id);
    const training = trainingMap.get(student.id);
    const types = new Set<ProblemType>(["churn"]);
    const evidence: ProblemEvidence[] = [];

    if (payment) {
      types.add("payment");
      evidence.push(paymentEvidence(payment));
    }
    if (training) {
      types.add("training");
      evidence.push(trainingEvidence(training));
    }
    for (const reason of student.reasons.slice(0, 3)) {
      if (payment && reason.code === "payment") continue;
      evidence.push({
        code: reason.code,
        label: reason.label,
        detail: reason.detail,
        points: reason.points,
      });
    }

    const churnDays = student.riskBand === "high" ? 7 : 30;
    const days = Math.min(
      churnDays,
      payment ? 7 : 99,
      training ? trainingDays(training) : 99,
    );
    const impact =
      student.valueAtRiskCents +
      (payment?.totalCents ?? 0);
    const summaryParts = [
      student.topReason.label,
      payment ? "mensalidade em aberto" : null,
      training ? "treino vencido" : null,
    ].filter(Boolean);

    problems.set(
      student.id,
      baseProblem({
        studentId: student.id,
        studentName: student.name,
        student,
        types,
        evidence,
        impactCents: impact,
        days,
        churnBand: student.riskBand,
        title:
          types.size > 1
            ? `${student.name}: ${types.size} sinais pedem ação`
            : `${student.name} pode cancelar em até ${churnDays} dias`,
        summary: `${summaryParts.join(" + ")}. ${formatBRL(impact)} em jogo.`,
        training,
      }),
    );
  }

  const queueIdSet = new Set(queueIds);

  // Inadimplência fora da fila de risco: o dono também precisa ver.
  for (const candidate of paymentCandidates(orgId, 20)) {
    if (queueIdSet.has(candidate.id)) continue;

    problems.set(
      candidate.id,
      baseProblem({
        studentId: candidate.id,
        studentName: candidate.name,
        student: null,
        types: new Set<ProblemType>(["payment"]),
        evidence: [paymentEvidence(candidate)],
        impactCents: candidate.totalCents,
        days: 7,
        title: `${candidate.name} está com parcelas em aberto`,
        summary: `${candidate.count} parcela(s) · ${formatBRL(candidate.totalCents)} em atraso.`,
      }),
    );
  }

  // Treino vencido/ausente fora da fila de risco.
  for (const candidate of trainingCandidates(orgId, 20)) {
    if (queueIdSet.has(candidate.id)) continue;

    problems.set(
      candidate.id,
      baseProblem({
        studentId: candidate.id,
        studentName: candidate.name,
        student: null,
        types: new Set<ProblemType>(["training"]),
        evidence: [trainingEvidence(candidate)],
        impactCents: candidate.planValueCents,
        days: trainingDays(candidate),
        title: trainingTitle(candidate.name, candidate),
        summary: "Treino sem atualização; risco de queda de percepção de valor.",
        training: candidate,
      }),
    );
  }

  const visible = diversifyProblems(
    [...problems.values()].filter((problem) => problem.predictedWindow.days <= horizonDays),
    24,
  );

  const byTypeMap = new Map<ProblemType, { count: number; impactCents: number }>();
  for (const problem of visible) {
    const bucket = byTypeMap.get(problem.type) ?? { count: 0, impactCents: 0 };
    bucket.count += 1;
    bucket.impactCents += problem.impactCents;
    byTypeMap.set(problem.type, bucket);
  }

  const summary: ProblemSummary = {
    total: visible.length,
    open: visible.filter((problem) => problem.status === "open").length,
    impactCents: visible.reduce((sum, problem) => sum + problem.impactCents, 0),
    byType: [...byTypeMap.entries()]
      .map(([type, value]) => ({
        type,
        label: TYPE_LABELS[type],
        count: value.count,
        impactCents: value.impactCents,
      }))
      .sort((a, b) => b.impactCents - a.impactCents),
  };

  const compound = visible.filter((problem) => problem.type === "compound").length;
  const headline =
    visible.length === 0
      ? "Nenhum problema crítico nesta janela. Continue monitorando."
      : `${visible.length} ${visible.length === 1 ? "problema" : "problemas"} na janela de ${horizonDays} dias, ${formatBRL(
          summary.impactCents,
        )} em jogo${compound > 0 ? ` · ${compound} composto(s)` : ""}.`;

  return {
    org,
    horizonDays,
    generatedAt: new Date().toISOString(),
    headline,
    summary,
    problems: visible,
  };
}
