/**
 * Packs de nicho do Farol.
 *
 * Regra de produto: um motor, vários nichos. Nada aqui é fork de código: são
 * rótulos, benchmarks, pesos padrão e copy. O core (risco, fila, abordagem,
 * e-mail, ações) é compartilhado por todas as organizações.
 *
 * Foco comercial atual: academia. Escola fica como segundo pack, já pronto para
 * quando houver tração e validação de preço.
 */

import type { NicheId, ScoreWeights } from "./contracts.js";

export interface NicheVocabulary {
  student: string;
  studentPlural: string;
  class: string;
  classPlural: string;
  instructor: string;
  instructorPlural: string;
  plan: string;
  attendance: string;
  attendancePlural: string;
  assessment: string;
  practice: string;
  practicePlural: string;
  unit: string;
  unitPlural: string;
}

export interface NicheConfig {
  id: NicheId;
  /** Nome comercial do segmento, usado em cabeçalhos e sessão. */
  segmentLabel: string;
  description: string;
  benchmarkChurnPct: number;
  /** Rótulo do registro de avaliação no banco (seed/histórico). */
  assessmentLabel: string;
  defaultWeights: ScoreWeights;
  defaultThresholds: { high: number; mid: number };
  comboMultiplier: number;
  pricing: {
    essentialCents: number;
    networkPerUnitCents: number;
  };
  vocabulary: NicheVocabulary;
  landing: {
    eyebrow: string;
    support: string;
    footer: string;
  };
  email: {
    intro: string;
  };
}

/** Pesos iniciais iguais para os dois nichos. Ajuste com dados reais de cada um. */
const BASE_WEIGHTS: ScoreWeights = {
  recency: 30,
  frequencyDrop: 25,
  payment: 15,
  tenure: 10,
  scheduleChange: 10,
  assessment: 10,
};

const BASE_THRESHOLDS = { high: 60, mid: 35 };
const BASE_COMBO = 1.15;
const BASE_PRICING = { essentialCents: 29_700, networkPerUnitCents: 24_700 };

export const DEFAULT_NICHE: NicheId = "academia";

export const NICHES: Record<NicheId, NicheConfig> = {
  academia: {
    id: "academia",
    segmentLabel: "Academia",
    description:
      "Academias, estúdios de musculação, cross, pilates e natação com base ativa e risco de evasão silenciosa.",
    benchmarkChurnPct: 4.1,
    assessmentLabel: "Avaliação física",
    defaultWeights: { ...BASE_WEIGHTS },
    defaultThresholds: { ...BASE_THRESHOLDS },
    comboMultiplier: BASE_COMBO,
    pricing: { ...BASE_PRICING },
    vocabulary: {
      student: "aluno",
      studentPlural: "alunos",
      class: "turma",
      classPlural: "turmas",
      instructor: "instrutor",
      instructorPlural: "instrutores",
      plan: "plano",
      attendance: "check-in",
      attendancePlural: "check-ins",
      assessment: "reavaliação física",
      practice: "treino",
      practicePlural: "treinos",
      unit: "unidade",
      unitPlural: "unidades",
    },
    landing: {
      eyebrow: "Retenção para academias",
      support:
        "O Farol Amigo lê a frequência e os pagamentos que sua academia já registra e transforma isso em uma lista curta: quem está prestes a cancelar, quanto está em jogo e o que dizer na ligação.",
      footer: "Radar de retenção para academias.",
    },
    email: {
      intro:
        "Cada nome vem com o motivo, a estratégia e o roteiro do contato. Leva menos de quinze minutos.",
    },
  },
  escola: {
    id: "escola",
    segmentLabel: "Escola de idiomas",
    description:
      "Escolas de idiomas e cursos livres com turmas por nível, matrícula e evasão entre módulos.",
    benchmarkChurnPct: 3.4,
    assessmentLabel: "Teste de nível",
    defaultWeights: { ...BASE_WEIGHTS },
    defaultThresholds: { ...BASE_THRESHOLDS },
    comboMultiplier: BASE_COMBO,
    pricing: { ...BASE_PRICING },
    vocabulary: {
      student: "aluno",
      studentPlural: "alunos",
      class: "turma",
      classPlural: "turmas",
      instructor: "professor",
      instructorPlural: "professores",
      plan: "matrícula",
      attendance: "presença",
      attendancePlural: "presenças",
      assessment: "teste de nível",
      practice: "aula",
      practicePlural: "aulas",
      unit: "unidade",
      unitPlural: "unidades",
    },
    landing: {
      eyebrow: "Retenção para escolas de idiomas",
      support:
        "O Farol Amigo lê a presença e as matrículas que sua escola já registra e transforma isso em uma lista curta: quem está prestes a sair, quanto está em jogo e o que dizer no contato.",
      footer: "Radar de retenção para escolas de idiomas.",
    },
    email: {
      intro:
        "Cada nome vem com o motivo, a estratégia e o roteiro do contato. Leva menos de quinze minutos.",
    },
  },
};

export function nicheFor(id: NicheId): NicheConfig {
  return NICHES[id] ?? NICHES[DEFAULT_NICHE];
}

/** Alias semântico: hoje `segment` e `niche` têm os mesmos valores. */
export function nicheForSegment(segment: NicheId): NicheConfig {
  return nicheFor(segment);
}
