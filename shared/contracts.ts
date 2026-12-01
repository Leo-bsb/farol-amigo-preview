/**
 * Farol Amigo — contratos compartilhados entre API e interface.
 *
 * REGRA DE OURO: este arquivo é a fonte única de verdade do formato JSON.
 * O servidor (`server/`) produz exatamente estas formas; o cliente (`web/`)
 * consome exatamente estas formas. Nenhum dos dois redefine tipos de API.
 */

/* ------------------------------------------------------------------ */
/* Domínio                                                             */
/* ------------------------------------------------------------------ */

export type Segment = "academia" | "escola";
/** Nicho comercial. Hoje espelha `Segment`; separado para evoluir sem quebrar a API. */
export type NicheId = Segment;
export type RiskBand = "high" | "mid" | "low";
export type ActionKind = "call" | "email" | "visit" | "whatsapp";
export type ActionOutcome = "pending" | "reached" | "returned" | "refused" | "no_answer";
export type PaymentStatus = "paid" | "late" | "open";

export type ReasonCode =
  | "recency"
  | "frequency_drop"
  | "payment"
  | "tenure"
  | "schedule_change"
  | "assessment"
  | "combo";

/* ------------------------------------------------------------------ */
/* Organização / sessão                                                */
/* ------------------------------------------------------------------ */

export interface OrgSummary {
  id: string;
  name: string;
  /** Rótulo humano do segmento: "Academia" | "Escola de idiomas" */
  segmentLabel: string;
  segment: Segment;
  city: string;
  plan: "Essencial" | "Rede" | "Demonstração";
  /** Mensalidade do Farol para esta organização, em centavos (0 na demonstração). */
  monthlyFeeCents: number;
  units: number;
  students: number;
  /** Módulos efetivos (plano + override). A UI usa para esconder/bloquear telas. */
  modules: ModuleId[];
  /** Frase curta usada nos cartões de demonstração. */
  tagline: string;
}

export interface UnitSummary {
  id: string;
  name: string;
  address: string;
  students: number;
}

export interface SessionResponse {
  token: string;
  org: OrgSummary;
  demo: true;
}

/* ------------------------------------------------------------------ */
/* Risco                                                               */
/* ------------------------------------------------------------------ */

export interface RiskReason {
  code: ReasonCode;
  label: string;
  detail: string;
  /** Pontos que este sinal somou ao score (antes do multiplicador). */
  points: number;
}

export interface ScoreBreakdownItem {
  code: ReasonCode;
  label: string;
  points: number;
  max: number;
}

/* ------------------------------------------------------------------ */
/* Abordagem (contenção de churn)                                      */
/* ------------------------------------------------------------------ */

export type OutreachTone = "urgent" | "warm" | "practical" | "direct";

export interface OutreachObjection {
  /** Objeção provável, na voz do aluno. */
  objection: string;
  /** Resposta curta e humana para o gestor usar. */
  response: string;
}

export interface OutreachPlan {
  /** Canal recomendado para o primeiro contato. */
  channel: "whatsapp" | "ligacao" | "presencial";
  /** Nome curto da estratégia, ex.: "Resgate de rotina". */
  strategy: string;
  /** Por que este aluno e por que agora. */
  angle: string;
  /** Oferta operacional autorizada, sem desconto inventado. */
  offer: string;
  /** Próximo passo concreto depois do primeiro contato. */
  nextStep: string;
  /** Melhor janela para falar com o aluno. */
  bestTime: string;
  /** Objeções prováveis e como responder. */
  objections: OutreachObjection[];
  /** Mensagem pronta para WhatsApp, em nome do gestor. */
  whatsappMessage: string;
  /** Link wa.me com a mensagem codificada; null quando o telefone é inválido. */
  whatsappUrl: string | null;
  /** Roteiro falado para quando a conversa acontecer por ligação. */
  callScript: string;
  /** Passos de follow-up (D+2, D+5, D+7). */
  followUp: string[];
  tone: OutreachTone;
}

export interface OutreachReasonSummary {
  code: ReasonCode;
  label: string;
  students: number;
  valueAtRiskCents: number;
}

export interface OutreachCampaign {
  totalStudents: number;
  totalValueAtRiskCents: number;
  byReason: OutreachReasonSummary[];
  /** Sequência sugerida para a semana. */
  steps: { day: string; title: string; detail: string }[];
  /** Resumo executivo em uma frase. */
  headline: string;
}

export interface OutreachPlanResponse {
  org: OrgSummary;
  snapshotDate: string;
  campaign: OutreachCampaign;
  items: QueueItem[];
}

/* ------------------------------------------------------------------ */
/* Centro de problemas (antecipação)                                   */
/* ------------------------------------------------------------------ */

export type ProblemType =
  | "churn"
  | "payment"
  | "training"
  | "compound"
  | "occupancy"
  | "equipment"
  | "contracts"
  | "team";

/** Domínio de problema. Também é o identificador de módulo comercial. */
export type ProblemDomain =
  | "retention"
  | "occupancy"
  | "training"
  | "team"
  | "equipment"
  | "receivables"
  | "contracts"
  | "reputation";

export type ModuleId = ProblemDomain;

export type ProblemSubjectKind =
  | "student"
  | "class"
  | "unit"
  | "asset"
  | "contract"
  | "employee";

export type ProblemConfidence = "low" | "medium" | "high";
export type ProblemStatus =
  | "open"
  | "monitoring"
  | "in_progress"
  | "resolved"
  | "dismissed";

export type ProblemActionKind =
  | "contact"
  | "payment"
  | "training"
  | "review"
  | "maintenance"
  | "schedule"
  | "renegotiate"
  | "assign"
  | "inspect";

export interface ProblemEvidence {
  code: string;
  label: string;
  detail: string;
  /** Pontuação/força do sinal quando aplicável. */
  points?: number;
  /** Origem do dado: attendance, payments, equipment, contracts etc. */
  source?: string;
}

/** Parcela do impacto financeiro, com o método explícito. */
export interface ProblemImpactItem {
  label: string;
  cents: number;
  /** Ex.: "3 mensalidades", "4 semanas de vaga", "reparo estimado". */
  method: string;
}

export interface ProblemAction {
  title: string;
  owner: string;
  /** Data-limite sugerida em ISO (YYYY-MM-DD). */
  dueAt: string;
  kind: ProblemActionKind;
}

export interface ProblemSubject {
  kind: ProblemSubjectKind;
  id: string;
  label: string;
  /** Rota opcional para abrir a ficha/tela do sujeito. */
  href?: string;
}

export interface Problem {
  id: string;
  domain: ProblemDomain;
  /** Código estável do detector, ex.: "class_underfilled". */
  code: string;
  type: ProblemType;
  typeLabel: string;
  subject: ProblemSubject;
  title: string;
  summary: string;
  predictedWindow: {
    label: string;
    start: string;
    end: string;
    days: number;
  };
  confidence: ProblemConfidence;
  impactCents: number;
  /** Obrigatório para problemas novos; mantém a fórmula visível. */
  impactBreakdown: ProblemImpactItem[];
  evidence: ProblemEvidence[];
  actions: ProblemAction[];
  status: ProblemStatus;
  owner?: string | null;
  dueAt?: string | null;
  studentId: string | null;
  /** Sinais/códigos que compõem o problema. */
  signals: string[];
  /** Presente quando o problema é de aluno. Reaproveita a ficha/fila existente. */
  student: QueueItem | null;
}

export interface ProblemDomainSummary {
  domain: ProblemDomain;
  label: string;
  count: number;
  impactCents: number;
}

export interface ProblemSummary {
  total: number;
  open: number;
  impactCents: number;
  byType: { type: ProblemType; label: string; count: number; impactCents: number }[];
  byDomain: ProblemDomainSummary[];
}

export interface ModuleSummary {
  id: ModuleId;
  name: string;
  description: string;
  enabled: boolean;
  /** Rótulo do plano mínimo que inclui o módulo. */
  planLabel: string;
  /** Explica por que está bloqueado, quando aplicável. */
  lockedReason: string | null;
}

export interface ProblemCenterResponse {
  org: OrgSummary;
  horizonDays: number;
  generatedAt: string;
  headline: string;
  summary: ProblemSummary;
  modules: ModuleSummary[];
  problems: Problem[];
}

export interface UpdateProblemStateRequest {
  status: "open" | "in_progress" | "resolved" | "dismissed";
  owner?: string;
  note?: string;
}

/**
 * Item da fila de ação ("Hoje").
 */
export interface QueueItem {
  id: string;
  name: string;
  initials: string;
  /** Pack de nicho que define vocabulário, benchmark e defaults. */
  niche: NicheId;
  unitId: string;
  unitName: string;
  planName: string;
  planValueCents: number;
  phone: string;
  className: string | null;
  /** Ex.: "Terça, 19:00". Null quando o aluno não tem turma. */
  classSchedule: string | null;
  instructor: string | null;
  joinedAt: string;
  tenureDays: number;
  lastVisitAt: string | null;
  daysSinceLastVisit: number | null;
  attendance30d: number;
  riskScore: number;
  riskBand: RiskBand;
  valueAtRiskCents: number;
  topReason: RiskReason;
  reasons: RiskReason[];
  /** Roteiro curto de abordagem, derivado do motivo principal. */
  script: string;
  /** Estratégia de contenção pronta para executar. */
  outreach: OutreachPlan;
  lastAction: ActionRecord | null;
}

/* ------------------------------------------------------------------ */
/* Aluno                                                               */
/* ------------------------------------------------------------------ */

export interface StudentClass {
  id: string;
  name: string;
  modality: string;
  weekday: number; // 0 = domingo
  weekdayLabel: string;
  startTime: string; // "19:00"
  instructor: string;
  capacity: number;
  enrolled: number;
}

export interface PaymentRecord {
  id: string;
  dueDate: string;
  paidAt: string | null;
  amountCents: number;
  status: PaymentStatus;
}

export interface AttendanceRecord {
  date: string;
  present: boolean;
  className: string;
}

export interface TimelineEvent {
  id: string;
  type: "visit" | "payment" | "assessment" | "schedule" | "action" | "enrollment" | "churn";
  date: string;
  title: string;
  detail: string;
  tone: "neutral" | "positive" | "warning" | "danger";
}

export interface ActionRecord {
  id: string;
  studentId: string;
  studentName: string;
  kind: ActionKind;
  outcome: ActionOutcome;
  note: string | null;
  createdBy: string;
  createdAt: string;
}

export interface StudentDetail extends QueueItem {
  email: string;
  status: "active" | "cancelled";
  cancelledAt: string | null;
  cancelReason: string | null;
  classes: StudentClass[];
  payments: PaymentRecord[];
  attendance: AttendanceRecord[];
  assessments: { id: string; date: string; type: string }[];
  timeline: TimelineEvent[];
  actions: ActionRecord[];
  scoreBreakdown: ScoreBreakdownItem[];
  /** Média de visitas/semana nas últimas 12 semanas, por semana (gráfico). */
  attendanceSeries: { weekLabel: string; visits: number; baseline: number }[];
}

/* ------------------------------------------------------------------ */
/* Painel inicial                                                      */
/* ------------------------------------------------------------------ */

export interface ChurnPoint {
  /** "2026-06" */
  month: string;
  label: string; // "jun"
  churnPct: number;
  lost: number;
}

export interface ClassRisk {
  id: string;
  name: string;
  modality: string;
  weekdayLabel: string;
  startTime: string;
  instructor: string;
  enrolled: number;
  capacity: number;
  occupancyPct: number;
  highRisk: number;
  churnPct: number;
}

export interface DashboardResponse {
  org: OrgSummary;
  snapshotDate: string;
  stats: {
    activeStudents: number;
    highRisk: number;
    midRisk: number;
    valueAtRiskCents: number;
    recovered30d: number;
    recoveredValue30dCents: number;
    churnPct: number;
    churnPrevPct: number;
    benchmarkChurnPct: number;
    actionsThisWeek: number;
    actionsTarget: number;
  };
  queue: QueueItem[];
  churnSeries: ChurnPoint[];
  topClasses: ClassRisk[];
  lastImport: { fileName: string; rows: number; createdAt: string } | null;
}

/* ------------------------------------------------------------------ */
/* Mapa de evasão                                                      */
/* ------------------------------------------------------------------ */

export interface ModalityRisk {
  label: string;
  students: number;
  churnPct: number;
}

export interface TenureBucket {
  label: string;
  students: number;
  churnPct: number;
}

export interface SlotOccupancy {
  /** "Seg 19h" */
  label: string;
  weekday: number;
  hour: number;
  capacity: number;
  enrolled: number;
  occupancyPct: number;
  highRisk: number;
}

export interface MapResponse {
  org: OrgSummary;
  snapshotDate: string;
  churnSeries: ChurnPoint[];
  byModality: ModalityRisk[];
  byTenure: TenureBucket[];
  bySlot: SlotOccupancy[];
  classes: ClassRisk[];
  totals: {
    churnPct: number;
    benchmarkChurnPct: number;
    avgOccupancyPct: number;
    emptySeats: number;
  };
}

/* ------------------------------------------------------------------ */
/* Recuperação                                                         */
/* ------------------------------------------------------------------ */

export interface RecoveryWeek {
  label: string;
  contacted: number;
  returned: number;
}

export interface RecoveryByReason {
  label: string;
  contacted: number;
  returned: number;
  conversionPct: number;
}

export interface RecoveryByKind {
  kind: ActionKind;
  label: string;
  contacted: number;
  returned: number;
  conversionPct: number;
}

export interface RecoveryResponse {
  org: OrgSummary;
  periodDays: number;
  /** Alunos distintos contatados no período (não o número de tentativas). */
  contacted: number;
  /** Alunos distintos com desfecho `returned` no período. */
  returned: number;
  refused: number;
  noAnswer: number;
  pending: number;
  recoveredValueCents: number;
  conversionPct: number;
  /** Mensalidade do Farol no mês corrente. */
  planMonthlyFeeCents: number;
  /** Custo do plano proporcional ao período consultado. */
  planCostCents: number;
  /** `recoveredValueCents / planCostCents`, arredondado a 1 casa. */
  paybackMultiple: number;
  /** Valor recuperado menos o custo do plano no período. */
  netValueCents: number;
  series: RecoveryWeek[];
  byReason: RecoveryByReason[];
  byKind: RecoveryByKind[];
  recent: ActionRecord[];
}

/* ------------------------------------------------------------------ */
/* Configurações                                                       */
/* ------------------------------------------------------------------ */

export interface ScoreWeights {
  recency: number;
  frequencyDrop: number;
  payment: number;
  tenure: number;
  scheduleChange: number;
  assessment: number;
}

export interface SettingsResponse {
  org: OrgSummary;
  units: UnitSummary[];
  weights: ScoreWeights;
  comboMultiplier: number;
  thresholds: { high: number; mid: number };
  /** Soma dos pesos. Precisa ser exatamente 100 para salvar. */
  weightsTotal: number;
  importHistory: {
    id: string;
    fileName: string;
    rows: number;
    inserted: number;
    updated: number;
    skipped: number;
    createdAt: string;
  }[];
  lastSyncAt: string | null;
}

export interface UpdateWeightsRequest {
  weights: ScoreWeights;
  comboMultiplier?: number;
  thresholds?: { high: number; mid: number };
}

/* ------------------------------------------------------------------ */
/* Importação CSV                                                      */
/* ------------------------------------------------------------------ */

export interface ImportPreviewRequest {
  fileName: string;
  csv: string;
}

export interface ImportPreviewResponse {
  fileName: string;
  detectedColumns: string[];
  mapping: {
    name: string | null;
    email: string | null;
    phone: string | null;
    planName: string | null;
    planValue: string | null;
    joinedAt: string | null;
    lastVisitAt: string | null;
  };
  totalRows: number;
  sample: Record<string, string>[];
  warnings: string[];
  canCommit: boolean;
}

export interface ImportCommitResponse {
  logId: string;
  fileName: string;
  rows: number;
  inserted: number;
  updated: number;
  skipped: number;
  warnings: string[];
}

/* ------------------------------------------------------------------ */
/* Ações                                                               */
/* ------------------------------------------------------------------ */

export interface CreateActionRequest {
  studentId: string;
  kind: ActionKind;
  outcome: ActionOutcome;
  note?: string | null;
}

export interface CreateActionResponse {
  action: ActionRecord;
  /** Estado atualizado do aluno, para a fila refletir na hora. */
  student: QueueItem;
}

/* ------------------------------------------------------------------ */
/* E-mail de segunda                                                   */
/* ------------------------------------------------------------------ */

export type EmailProvider = "resend" | "preview";
export type EmailStatus = "sent" | "preview" | "failed";

export interface EmailSettings {
  enabled: boolean;
  recipients: string[];
  /** 0 = domingo … 1 = segunda */
  weekday: number;
  hour: number;
  timezone: string;
  lastSentAt: string | null;
  nextSendAt: string | null;
  provider: EmailProvider;
  fromAddress: string;
}

export interface EmailSettingsResponse {
  org: OrgSummary;
  settings: EmailSettings;
}

export interface UpdateEmailSettingsRequest {
  enabled?: boolean;
  recipients?: string[];
  weekday?: number;
  hour?: number;
}

export interface EmailPreviewResponse {
  subject: string;
  html: string;
  text: string;
  recipientCount: number;
  itemCount: number;
  valueAtRiskCents: number;
}

export interface EmailLogEntry {
  id: string;
  sentAt: string;
  status: EmailStatus;
  provider: EmailProvider;
  recipients: string[];
  subject: string;
  itemCount: number;
  error: string | null;
}

export interface SendEmailResponse {
  log: EmailLogEntry;
  /** true quando não há RESEND_API_KEY e o e-mail foi gravado em disco. */
  preview: boolean;
  outboxFile: string | null;
}

/* ------------------------------------------------------------------ */
/* Pro v2 — treino e reavaliação                                       */
/* ------------------------------------------------------------------ */

export type TrainingPlanStatus = "active" | "stale" | "missing";
export type AssessmentStatus = "ok" | "due" | "overdue" | "missing";
export type TrainingFlag =
  | "plan_missing"
  | "plan_stale"
  | "plan_review_due"
  | "adherence_low"
  | "assessment_missing"
  | "assessment_overdue"
  | "assessment_due_soon";

export interface AssessmentRecord {
  id: string;
  studentId: string;
  date: string;
  type: string;
  professional: string | null;
  nextDueAt: string | null;
}

export interface TrainingStudent {
  studentId: string;
  name: string;
  unitName: string;
  planName: string;
  phone: string;
  instructor: string | null;
  planStatus: TrainingPlanStatus;
  planUpdatedAt: string | null;
  nextReviewAt: string | null;
  prescribedSessionsPerWeek: number | null;
  adherencePct: number | null;
  lastAssessmentAt: string | null;
  assessmentDueAt: string | null;
  assessmentStatus: AssessmentStatus;
  flags: TrainingFlag[];
}

export interface TrainingInstructorSummary {
  name: string;
  students: number;
  overdue: number;
  missing: number;
}

export interface TrainingOverviewResponse {
  org: OrgSummary;
  generatedAt: string;
  summary: {
    activeStudents: number;
    withPlan: number;
    planMissing: number;
    planStale: number;
    assessmentOverdue: number;
    assessmentDueSoon: number;
    adherenceLow: number;
  };
  instructors: TrainingInstructorSummary[];
  items: TrainingStudent[];
}

export interface UpsertTrainingPlanRequest {
  instructor?: string;
  status?: "active" | "stale";
  prescribedSessionsPerWeek?: number | null;
  startedAt?: string | null;
  nextReviewAt?: string | null;
}

export interface CreateAssessmentRequest {
  studentId: string;
  date?: string;
  type?: string;
  professional?: string | null;
  nextDueAt?: string | null;
}

export interface CreateAssessmentResponse {
  assessment: AssessmentRecord;
  training: TrainingStudent;
}

/* ------------------------------------------------------------------ */
/* Financeiro — recebíveis e contratos                                 */
/* ------------------------------------------------------------------ */

export interface ReceivableItem {
  studentId: string;
  studentName: string;
  unitName: string;
  phone: string;
  dueDate: string;
  amountCents: number;
  status: "open" | "late";
  daysOverdue: number;
  cardStatus: "active" | "failed" | "expiring" | "unknown";
  attempts: number;
  lastAttemptAt: string | null;
  contractEndsAt: string | null;
}

export interface SupplierContractItem {
  id: string;
  supplier: string;
  category: string;
  unitId: string | null;
  unitName: string | null;
  monthlyValueCents: number;
  startsAt: string | null;
  endsAt: string | null;
  autoRenew: boolean;
  noticeDays: number;
  nextAdjustmentAt: string | null;
  adjustmentIndex: string | null;
  documentUrl: string | null;
  status: "active" | "expiring" | "cancelled" | "expired";
}

export interface FinanceOverviewResponse {
  org: OrgSummary;
  generatedAt: string;
  summary: {
    overdueCents: number;
    overdueStudents: number;
    cardFailed: number;
    dueSoonCents: number;
    contractsMonthlyCents: number;
    contractsRenewing: number;
    contractsAdjusting: number;
  };
  receivables: ReceivableItem[];
  contracts: SupplierContractItem[];
}

export interface UpsertSupplierContractRequest {
  supplier: string;
  category: string;
  unitId?: string | null;
  monthlyValueCents: number;
  startsAt?: string | null;
  endsAt?: string | null;
  autoRenew?: boolean;
  noticeDays?: number;
  nextAdjustmentAt?: string | null;
  adjustmentIndex?: string | null;
  documentUrl?: string | null;
  status?: "active" | "expiring" | "cancelled" | "expired";
}

export interface CreateRenegotiationRequest {
  studentId: string;
  originalAmountCents: number;
  agreedAmountCents: number;
  installments: number;
  firstDueDate: string;
}

export interface RenegotiationRecord {
  id: string;
  studentId: string;
  originalAmountCents: number;
  agreedAmountCents: number;
  installments: number;
  firstDueDate: string;
  status: "active" | "broken" | "completed";
  createdAt: string;
  updatedAt: string;
}

/* ------------------------------------------------------------------ */
/* Cobrança do Farol — Asaas                                            */
/* ------------------------------------------------------------------ */

export type BillingStatus = "trial" | "active" | "past_due" | "cancelled" | "mock";

export interface BillingStatusResponse {
  orgId: string;
  status: BillingStatus;
  provider: "asaas" | "mock";
  plan: string;
  monthlyFeeCents: number;
  trialEndsAt: string | null;
  customerId: string | null;
  subscriptionId: string | null;
  checkoutUrl: string | null;
  lastEventAt: string | null;
  /** true quando não há ASAAS_API_KEY e nenhuma cobrança real será feita. */
  mock: boolean;
}

export interface CreateCheckoutRequest {
  plan?: "Essencial" | "Rede";
  /** CPF/CNPJ do responsável; obrigatório apenas no modo Asaas real. */
  document?: string;
  /** E-mail de cobrança; sem ele, usa o primeiro destinatário do e-mail semanal. */
  email?: string;
}

export interface CreateCheckoutResponse {
  provider: "asaas" | "mock";
  mock: boolean;
  checkoutUrl: string | null;
  customerId: string | null;
  subscriptionId: string | null;
  status: BillingStatus;
}

export interface BillingEvent {
  id: string;
  orgId: string;
  provider: "asaas" | "mock";
  eventType: string;
  externalId: string;
  status: string;
  receivedAt: string;
  processedAt: string | null;
}

/* ------------------------------------------------------------------ */
/* Erros                                                               */
/* ------------------------------------------------------------------ */

export interface ApiError {
  error: string;
  message: string;
  details?: unknown;
}
