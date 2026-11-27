import type { Segment } from "../../../shared/contracts.js";
import { NICHES } from "../../../shared/niches.js";

export const SEED = 20261126;

export interface UnitConfig {
  id: string;
  name: string;
  address: string;
}

export interface ClassConfig {
  id: string;
  unitId: string;
  name: string;
  modality: string;
  weekday: number;
  startTime: string;
  durationMin: number;
  capacity: number;
  instructor: string;
  level: string;
}

export interface PlanConfig {
  name: string;
  valueCents: number;
  weight: number;
}

export interface OrgConfig {
  id: string;
  key: string;
  name: string;
  segment: Segment;
  city: string;
  plan: "Essencial" | "Rede" | "Demonstração";
  units: UnitConfig[];
  classes: ClassConfig[];
  plans: PlanConfig[];
  /** Quantidade de alunos ativos no momento do seed. */
  activeTarget: number;
  /** Cancelados nos últimos 180 dias. */
  cancelledTarget: number;
  /** Cancelados nos últimos 30 dias (para o churn corrente). */
  cancelledLast30: number;
  highCohort: number;
  midCohort: number;
  /** Faixa de turmas por aluno ativo. */
  enrollments: [number, number];
  /** Peso relativo da modalidade/idioma principal. */
  primaryModalityWeights: Record<string, number>;
  assessmentType: string;
  cancelReasons: { reason: string; weight: number }[];
  benchmarkChurnPct: number;
  /** Destinatários padrão do e-mail de segunda (seed da demo). */
  emailRecipients: string[];
}

const ACADEMY_INSTRUCTORS = [
  "Camila Ferraz",
  "Rafael Nogueira",
  "Juliana Prado",
  "Diego Mota",
  "Larissa Campos",
  "Thiago Ramos",
  "Beatriz Salles",
  "Marcos Vinícius",
];

const SCHOOL_INSTRUCTORS = [
  "Helena Duarte",
  "Otávio Mendes",
  "Renata Bastos",
  "Caio Furtado",
  "Patrícia Lemos",
  "André Siqueira",
];

interface ClassTemplate {
  label: string;
  modality: string;
  level: string;
  weekday: number;
  startTime: string;
  durationMin: number;
  capacity: number;
}

const ACADEMY_TEMPLATES: ClassTemplate[] = [
  { label: "Musculação — Manhã", modality: "Musculação", level: "Livre", weekday: 1, startTime: "06:30", durationMin: 60, capacity: 120 },
  { label: "Musculação — Almoço", modality: "Musculação", level: "Livre", weekday: 2, startTime: "12:00", durationMin: 60, capacity: 90 },
  { label: "Musculação — Noite", modality: "Musculação", level: "Livre", weekday: 1, startTime: "19:00", durationMin: 60, capacity: 150 },
  { label: "Musculação — Noite B", modality: "Musculação", level: "Livre", weekday: 4, startTime: "20:00", durationMin: 60, capacity: 150 },
  { label: "Cross Training — Iniciante", modality: "Cross Training", level: "Iniciante", weekday: 1, startTime: "18:00", durationMin: 50, capacity: 45 },
  { label: "Cross Training — Intermediário", modality: "Cross Training", level: "Intermediário", weekday: 2, startTime: "19:00", durationMin: 50, capacity: 40 },
  { label: "Cross Training — Avançado", modality: "Cross Training", level: "Avançado", weekday: 3, startTime: "20:00", durationMin: 50, capacity: 35 },
  { label: "Cross Training — Manhã", modality: "Cross Training", level: "Iniciante", weekday: 4, startTime: "07:00", durationMin: 50, capacity: 30 },
  { label: "Pilates — Turma A", modality: "Pilates", level: "Livre", weekday: 2, startTime: "08:00", durationMin: 50, capacity: 24 },
  { label: "Pilates — Turma B", modality: "Pilates", level: "Livre", weekday: 4, startTime: "09:00", durationMin: 50, capacity: 24 },
  { label: "Pilates — Fim de tarde", modality: "Pilates", level: "Livre", weekday: 5, startTime: "17:00", durationMin: 50, capacity: 20 },
  { label: "Natação — Iniciante", modality: "Natação", level: "Iniciante", weekday: 1, startTime: "17:00", durationMin: 45, capacity: 30 },
  { label: "Natação — Intermediário", modality: "Natação", level: "Intermediário", weekday: 3, startTime: "18:00", durationMin: 45, capacity: 30 },
  { label: "Natação — Livre", modality: "Natação", level: "Livre", weekday: 6, startTime: "10:00", durationMin: 45, capacity: 36 },
];

const SCHOOL_TEMPLATES: ClassTemplate[] = [
  { label: "Inglês Básico I — Turma A", modality: "Inglês", level: "Básico I", weekday: 1, startTime: "18:00", durationMin: 60, capacity: 32 },
  { label: "Inglês Básico I — Turma B", modality: "Inglês", level: "Básico I", weekday: 3, startTime: "19:30", durationMin: 60, capacity: 32 },
  { label: "Inglês Básico II — Turma A", modality: "Inglês", level: "Básico II", weekday: 2, startTime: "18:00", durationMin: 60, capacity: 30 },
  { label: "Inglês Básico II — Turma B", modality: "Inglês", level: "Básico II", weekday: 4, startTime: "19:30", durationMin: 60, capacity: 30 },
  { label: "Inglês Intermediário I — Turma A", modality: "Inglês", level: "Intermediário I", weekday: 1, startTime: "19:30", durationMin: 60, capacity: 30 },
  { label: "Inglês Intermediário I — Turma B", modality: "Inglês", level: "Intermediário I", weekday: 3, startTime: "18:00", durationMin: 60, capacity: 30 },
  { label: "Inglês Intermediário II", modality: "Inglês", level: "Intermediário II", weekday: 2, startTime: "20:00", durationMin: 60, capacity: 28 },
  { label: "Inglês Avançado", modality: "Inglês", level: "Avançado", weekday: 4, startTime: "18:00", durationMin: 60, capacity: 28 },
  { label: "Inglês Conversação", modality: "Inglês", level: "Avançado", weekday: 6, startTime: "09:00", durationMin: 60, capacity: 24 },
  { label: "Espanhol Básico I — Turma A", modality: "Espanhol", level: "Básico I", weekday: 1, startTime: "08:00", durationMin: 60, capacity: 32 },
  { label: "Espanhol Básico I — Turma B", modality: "Espanhol", level: "Básico I", weekday: 2, startTime: "18:00", durationMin: 60, capacity: 32 },
  { label: "Espanhol Básico II", modality: "Espanhol", level: "Básico II", weekday: 3, startTime: "10:00", durationMin: 60, capacity: 30 },
  { label: "Espanhol Intermediário — Turma A", modality: "Espanhol", level: "Intermediário", weekday: 4, startTime: "14:00", durationMin: 60, capacity: 28 },
  { label: "Espanhol Intermediário — Turma B", modality: "Espanhol", level: "Intermediário", weekday: 1, startTime: "20:00", durationMin: 60, capacity: 28 },
  { label: "Espanhol Avançado", modality: "Espanhol", level: "Avançado", weekday: 3, startTime: "20:00", durationMin: 60, capacity: 26 },
  { label: "Espanhol Conversação", modality: "Espanhol", level: "Avançado", weekday: 6, startTime: "11:00", durationMin: 60, capacity: 22 },
  { label: "Francês Básico I — Turma A", modality: "Francês", level: "Básico I", weekday: 2, startTime: "14:00", durationMin: 60, capacity: 28 },
  { label: "Francês Básico I — Turma B", modality: "Francês", level: "Básico I", weekday: 4, startTime: "18:00", durationMin: 60, capacity: 28 },
  { label: "Francês Básico II", modality: "Francês", level: "Básico II", weekday: 1, startTime: "10:00", durationMin: 60, capacity: 26 },
  { label: "Francês Intermediário", modality: "Francês", level: "Intermediário", weekday: 3, startTime: "14:00", durationMin: 60, capacity: 24 },
  { label: "Francês Avançado", modality: "Francês", level: "Avançado", weekday: 2, startTime: "19:30", durationMin: 60, capacity: 22 },
  { label: "Francês Conversação", modality: "Francês", level: "Avançado", weekday: 6, startTime: "11:30", durationMin: 60, capacity: 20 },
  { label: "Espanhol Kids", modality: "Espanhol", level: "Kids", weekday: 6, startTime: "08:00", durationMin: 50, capacity: 24 },
  { label: "Inglês Kids", modality: "Inglês", level: "Kids", weekday: 6, startTime: "10:30", durationMin: 50, capacity: 24 },
];

function buildClasses(
  orgKey: string,
  units: UnitConfig[],
  templates: ClassTemplate[],
  instructors: string[],
): ClassConfig[] {
  const classes: ClassConfig[] = [];
  let index = 0;

  units.forEach((unit, unitIndex) => {
    for (const template of templates) {
      index += 1;
      classes.push({
        id: `cls_${orgKey}_${String(index).padStart(2, "0")}`,
        unitId: unit.id,
        name: template.label,
        modality: template.modality,
        weekday: template.weekday,
        startTime: template.startTime,
        durationMin: template.durationMin,
        capacity: template.capacity,
        instructor: instructors[(index + unitIndex * 3) % instructors.length] ?? instructors[0]!,
        level: template.level,
      });
    }
  });

  return classes;
}

const ACADEMY_UNITS: UnitConfig[] = [
  { id: "unit_acad_centro", name: "Movimento Centro", address: "Rua XV de Novembro, 1200 — Centro" },
  { id: "unit_acad_batel", name: "Movimento Batel", address: "Av. do Batel, 840 — Batel" },
];

const SCHOOL_UNITS: UnitConfig[] = [
  { id: "unit_idio_centro", name: "Horizonte Centro", address: "Rua Comendador Araújo, 500 — Centro" },
];

export const ORGS: OrgConfig[] = [
  {
    id: "acad-movimento",
    key: "acad",
    name: "Academia Movimento",
    segment: "academia",
    city: "Curitiba",
    plan: "Rede",
    units: ACADEMY_UNITS,
    classes: buildClasses("acad", ACADEMY_UNITS, ACADEMY_TEMPLATES, ACADEMY_INSTRUCTORS),
    plans: [
      { name: "Mensal", valueCents: 15990, weight: 0.6 },
      { name: "Trimestral", valueCents: 13990, weight: 0.25 },
      { name: "Anual", valueCents: 11990, weight: 0.15 },
    ],
    activeTarget: 780,
    cancelledTarget: 180,
    cancelledLast30: 50,
    highCohort: 28,
    midCohort: 78,
    enrollments: [3, 4],
    primaryModalityWeights: { Musculação: 0.4, "Cross Training": 0.3, Pilates: 0.16, Natação: 0.14 },
    assessmentType: NICHES.academia.assessmentLabel,
    cancelReasons: [
      { reason: "rotina", weight: 0.3 },
      { reason: "preço", weight: 0.22 },
      { reason: "mudança", weight: 0.18 },
      { reason: "lesão", weight: 0.12 },
      { reason: "insatisfação", weight: 0.1 },
      { reason: "conclusão", weight: 0.08 },
    ],
    benchmarkChurnPct: NICHES.academia.benchmarkChurnPct,
    emailRecipients: ["gestao@academiamovimento.com.br"],
  },
  {
    id: "idiomas-horizonte",
    key: "idio",
    name: "Idiomas Horizonte",
    segment: "escola",
    city: "Curitiba",
    plan: "Essencial",
    units: SCHOOL_UNITS,
    classes: buildClasses("idio", SCHOOL_UNITS, SCHOOL_TEMPLATES, SCHOOL_INSTRUCTORS),
    plans: [
      { name: "Mensal", valueCents: 12990, weight: 0.55 },
      { name: "Semestral", valueCents: 10990, weight: 0.3 },
      { name: "Anual", valueCents: 8990, weight: 0.15 },
    ],
    activeTarget: 520,
    cancelledTarget: 180,
    cancelledLast30: 22,
    highCohort: 24,
    midCohort: 62,
    enrollments: [2, 4],
    primaryModalityWeights: { Inglês: 0.5, Espanhol: 0.3, Francês: 0.2 },
    assessmentType: NICHES.escola.assessmentLabel,
    cancelReasons: [
      { reason: "conclusão", weight: 0.26 },
      { reason: "rotina", weight: 0.24 },
      { reason: "preço", weight: 0.2 },
      { reason: "mudança", weight: 0.16 },
      { reason: "insatisfação", weight: 0.1 },
      { reason: "lesão", weight: 0.04 },
    ],
    benchmarkChurnPct: NICHES.escola.benchmarkChurnPct,
    emailRecipients: ["coordenacao@idiomashorizonte.com.br"],
  },
];

export const ACTION_KINDS = ["call", "email", "visit", "whatsapp"] as const;
export const ACTION_OUTCOMES = ["returned", "reached", "no_answer", "refused", "pending"] as const;

export const ACTION_AUTHORS = [
  "Marina Souza",
  "Rafael Lima",
  "Bianca Rocha",
  "Eduardo Pires",
];

export const ACTION_NOTES = [
  "Pediu retorno na sexta à tarde.",
  "Vai pensar e retorna depois do dia 10.",
  "Mudou de turno no trabalho; vamos testar horário noturno.",
  "Aceitou remarcar a avaliação.",
  "Está viajando, retorna no próximo mês.",
  "Problema financeiro temporário; combinamos parcela.",
  "Prefere contato por WhatsApp.",
  "Não atendeu; tentar novamente amanhã.",
];
