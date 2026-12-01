import type {
  ModuleId,
  NicheId,
  ProblemAction,
  ProblemConfidence,
  ProblemDomain,
  ProblemEvidence,
  ProblemImpactItem,
  ProblemStatus,
  ProblemSubject,
  ProblemType,
  QueueItem,
} from "../../../shared/contracts.js";

/**
 * O problema calculado, antes de ganhar id/status/estado persistido.
 * O contrato compartilhado só declara o `Problem` final.
 */
export interface ProblemCandidate {
  domain: ProblemDomain;
  code: string;
  type: ProblemType;
  typeLabel: string;
  subject: ProblemSubject;
  title: string;
  summary: string;
  windowDays: number;
  confidence: ProblemConfidence;
  impactCents: number;
  impactBreakdown: ProblemImpactItem[];
  evidence: ProblemEvidence[];
  actions: ProblemAction[];
  signals: string[];
  studentId: string | null;
  student: QueueItem | null;
  owner: string | null;
  dueAt: string | null;
}

/** Labels centrais: evitam `if` espalhado por detector e por UI. */
export const TYPE_LABELS: Record<ProblemType, string> = {
  churn: "Risco de evasão",
  payment: "Risco de inadimplência",
  training: "Treino desatualizado",
  compound: "Risco composto",
  occupancy: "Ocupação",
  equipment: "Equipamento",
  contracts: "Contrato",
  team: "Equipe",
};

export const DOMAIN_LABELS: Record<ProblemDomain, string> = {
  retention: "Retenção",
  occupancy: "Ocupação",
  training: "Treino e reavaliação",
  team: "Equipe",
  equipment: "Equipamentos",
  receivables: "Recebíveis",
  contracts: "Contratos",
  reputation: "Reputação",
};

export const DOMAIN_TYPES: Record<ProblemDomain, ProblemType> = {
  retention: "churn",
  occupancy: "occupancy",
  training: "training",
  team: "team",
  equipment: "equipment",
  receivables: "payment",
  contracts: "contracts",
  reputation: "team",
};

export const CONFIDENCE_FACTOR: Record<ProblemConfidence, number> = {
  high: 1.2,
  medium: 1.0,
  low: 0.8,
};

export const CONFIDENCE_RANK: Record<ProblemConfidence, number> = {
  low: 1,
  medium: 2,
  high: 3,
};

/* ------------------------------------------------------------------ */
/* Contexto de aluno e operação                                        */
/* ------------------------------------------------------------------ */

export interface StudentRecord {
  id: string;
  name: string;
  email: string;
  phone: string;
  unitId: string;
  unitName: string;
  planName: string;
  planValueCents: number;
  joinedAt: string;
  /** Presente apenas para alunos com risco alto/médio no snapshot atual. */
  queueItem: QueueItem | null;
}

export interface PaymentAggregate {
  studentId: string;
  count: number;
  oldestDueDate: string;
  totalCents: number;
}

export interface PaymentAttemptSummary {
  id: string;
  studentId: string;
  paymentId: string;
  attemptedAt: string;
  result: "success" | "failed" | "chargeback";
  reason: string | null;
  amountCents: number;
}

export interface PaymentRow {
  studentId: string;
  amountCents: number;
  dueDate: string;
  method: string | null;
  externalId: string | null;
}

export interface EnrollmentRecord {
  studentId: string;
  classId: string;
  startedAt: string;
}

export interface ClassAttendanceWeek {
  start: string;
  end: string;
  present: number;
  absent: number;
}

export interface ClassRecord {
  id: string;
  unitId: string;
  name: string;
  modality: string;
  weekday: number;
  startTime: string;
  durationMin: number;
  capacity: number;
  instructor: string;
  enrolled: number;
  avgTicketCents: number;
  firstEnrollmentAt: string | null;
  waitlistCount: number;
  attendancePresent28d: number;
  attendanceAbsent28d: number;
  weeks: ClassAttendanceWeek[];
}

export interface AssessmentSummary {
  id: string;
  studentId: string;
  date: string;
  type: string;
  professional: string | null;
  nextDueAt: string | null;
}

export interface TrainingPlanSummary {
  id: string;
  studentId: string;
  updatedAt: string;
  status: "active" | "stale";
  instructor: string;
  startedAt: string | null;
  nextReviewAt: string | null;
  prescribedSessionsPerWeek: number | null;
}

export interface ActionSummary {
  id: string;
  studentId: string;
  kind: string;
  outcome: string;
  createdBy: string;
  createdAt: string;
  returnedAt: string | null;
}

export interface MaintenancePlanSummary {
  id: string;
  equipmentId: string;
  intervalDays: number | null;
  responsible: string | null;
  lastDoneAt: string | null;
  nextDueAt: string | null;
  active: boolean;
}

export interface MaintenanceEventSummary {
  id: string;
  equipmentId: string;
  kind: "preventive" | "corrective" | "inspection";
  status: "scheduled" | "in_progress" | "done" | "cancelled";
  startedAt: string | null;
  finishedAt: string | null;
  costCents: number;
  supplier: string | null;
}

export interface EquipmentIncidentSummary {
  id: string;
  equipmentId: string;
  reportedAt: string;
  description: string;
  severity: "low" | "medium" | "high";
  status: "open" | "resolved";
  resolvedAt: string | null;
}

export interface EquipmentRecord {
  id: string;
  unitId: string;
  name: string;
  category: string;
  brand: string | null;
  model: string | null;
  serial: string | null;
  criticality: "low" | "medium" | "high";
  replacementValueCents: number;
  status: "active" | "maintenance" | "down" | "retired";
  warrantyUntil: string | null;
  updatedAt: string;
  plans: MaintenancePlanSummary[];
  events: MaintenanceEventSummary[];
  incidents: EquipmentIncidentSummary[];
  lastCorrectiveCostCents: number;
  correctiveCost12mCents: number;
  correctiveCount90d: number;
  openIncidentDays: number;
}

export interface SupplierContractRecord {
  id: string;
  unitId: string | null;
  supplier: string;
  category: string;
  monthlyValueCents: number;
  startedAt: string | null;
  endsAt: string | null;
  autoRenew: boolean;
  noticeDays: number;
  nextAdjustmentAt: string | null;
  adjustmentIndex: string | null;
  status: "active" | "expiring" | "cancelled" | "expired";
}

export interface StudentContractRecord {
  id: string;
  studentId: string;
  planName: string;
  monthlyValueCents: number;
  startedAt: string;
  endsAt: string | null;
  billingMethod: string | null;
  cardStatus: string | null;
  cardExpiry: string | null;
  nextAdjustmentAt: string | null;
  adjustmentIndex: string | null;
  status: "active" | "cancelled" | "expired";
}

export interface RenegotiationRecord {
  id: string;
  studentId: string;
  originalAmountCents: number;
  agreedAmountCents: number;
  installments: number;
  firstDueDate: string;
  status: "active" | "broken" | "completed";
}

export interface RevenueContext {
  monthlyCents: number;
  perDayCents: number;
  byUnit: Map<string, { monthlyCents: number; perDayCents: number }>;
}

export interface ProblemContext {
  orgId: string;
  org: {
    id: string;
    name: string;
    segment: "academia" | "escola";
    city: string;
    plan: string;
    modulesJson: string | null;
  };
  reference: string;
  modules: ModuleId[];
  enabledModules: Set<ModuleId>;
  niche: NicheId;
  students: Map<string, StudentRecord>;
  queue: QueueItem[];
  queueById: Map<string, QueueItem>;
  lastVisit: Map<string, string>;
  attendance30d: Map<string, number>;
  attendance21d: Map<string, number>;
  attendancePrev30d: Map<string, number>;
  classes: Map<string, ClassRecord>;
  enrollmentsByStudent: Map<string, EnrollmentRecord[]>;
  enrollmentsByClass: Map<string, EnrollmentRecord[]>;
  payments: {
    openByStudent: Map<string, PaymentAggregate>;
    dueSoonByStudent: Map<string, PaymentAggregate>;
    attemptsByStudent: Map<string, PaymentAttemptSummary[]>;
    paidById: Map<string, PaymentRow>;
  };
  assessments: Map<string, AssessmentSummary>;
  trainingPlans: Map<string, TrainingPlanSummary>;
  actions: ActionSummary[];
  lastActionByStudent: Map<string, ActionSummary>;
  equipment: EquipmentRecord[];
  supplierContracts: SupplierContractRecord[];
  studentContracts: Map<string, StudentContractRecord[]>;
  renegotiations: Map<string, RenegotiationRecord[]>;
  waitlist: Map<string, number>;
  revenue: RevenueContext;
  /** Cache de sinais já cobertos por outro domínio (evita impacto duplicado). */
  claimedStudentIds: Set<string>;
}

export type DetectorContext = ProblemContext;

export interface ProblemDetector {
  id: string;
  domain: ProblemDomain;
  detect(ctx: ProblemContext): ProblemCandidate[];
}

/* ------------------------------------------------------------------ */
/* Helpers de candidato / impacto                                      */
/* ------------------------------------------------------------------ */

export function impactItem(
  label: string,
  cents: number,
  method: string,
): ProblemImpactItem {
  return { label, cents: Math.max(0, Math.round(cents)), method };
}

export function sumImpact(items: ProblemImpactItem[]): number {
  return items.reduce((sum, item) => sum + Math.max(0, item.cents), 0);
}

export function windowLabel(days: number): string {
  return `Próximos ${days} ${days === 1 ? "dia" : "dias"}`;
}

export function confidenceFor(
  signals: number,
  fallback: ProblemConfidence = "medium",
): ProblemConfidence {
  if (signals >= 3) return "high";
  if (signals === 2) {
    return fallback === "low" ? "medium" : "high";
  }
  return fallback;
}

export interface CandidateInput {
  domain: ProblemDomain;
  code: string;
  type?: ProblemType;
  typeLabel?: string;
  subject: ProblemSubject;
  title: string;
  summary: string;
  windowDays: number;
  confidence: ProblemConfidence;
  impactCents?: number;
  impactBreakdown?: ProblemImpactItem[];
  evidence: ProblemEvidence[];
  actions: ProblemAction[];
  signals?: string[];
  studentId?: string | null;
  student?: QueueItem | null;
  owner?: string | null;
  dueAt?: string | null;
}

export function makeCandidate(input: CandidateInput): ProblemCandidate {
  const type = input.type ?? DOMAIN_TYPES[input.domain];
  const breakdown = input.impactBreakdown ?? [];
  const impactCents = input.impactCents ?? sumImpact(breakdown);

  return {
    domain: input.domain,
    code: input.code,
    type,
    typeLabel: input.typeLabel ?? TYPE_LABELS[type],
    subject: input.subject,
    title: input.title,
    summary: input.summary,
    windowDays: Math.max(1, Math.round(input.windowDays)),
    confidence: input.confidence,
    impactCents: Math.max(0, Math.round(impactCents)),
    impactBreakdown: breakdown,
    evidence: input.evidence.filter((item) => item.label.trim().length > 0),
    actions: input.actions,
    signals: input.signals ?? [input.code],
    studentId: input.studentId ?? null,
    student: input.student ?? null,
    owner: input.owner ?? null,
    dueAt: input.dueAt ?? null,
  };
}

export function dedupeKey(candidate: Pick<ProblemCandidate, "domain" | "subject">): string {
  return `${candidate.domain}|${candidate.subject.kind}|${candidate.subject.id}`;
}

export function problemIdFor(candidate: Pick<ProblemCandidate, "domain" | "subject">): string {
  // Retenção mantém o id legado (`prb_<aluno>`) para preservar links e a UI.
  if (candidate.domain === "retention") return `prb_${candidate.subject.id}`;
  return `prb_${candidate.domain}_${candidate.subject.id}`;
}

export function defaultStatus(days: number): ProblemStatus {
  return days <= 30 ? "open" : "monitoring";
}
