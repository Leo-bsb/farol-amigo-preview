/**
 * Motor de abordagem — transforma um aluno de risco em um plano de contenção.
 *
 * Este arquivo é puro de propósito: não toca no banco. Recebe o contexto que a
 * fila já carregou e devolve estratégia, oferta, objeções, follow-up e a
 * mensagem pronta de WhatsApp. O envio continua manual: geramos apenas o link
 * `wa.me`, nunca disparamos mensagem pela API do WhatsApp.
 */

import type {
  OutreachCampaign,
  OutreachObjection,
  OutreachPlan,
  OutreachReasonSummary,
  OutreachTone,
  QueueItem,
  ReasonCode,
  RiskReason,
} from "../../../shared/contracts.js";
import {
  NICHES,
  type NicheConfig,
  type NicheVocabulary,
} from "../../../shared/niches.js";
import { formatBRL, formatTimeLabel, weekdayLabel } from "../lib/format.js";

/* ------------------------------------------------------------------ */
/* Telefone e link                                                     */
/* ------------------------------------------------------------------ */

/**
 * Normaliza para o formato internacional do WhatsApp: só dígitos, com `55`.
 * Aceita "(41) 99999-8888", "41999998888", "+55 41 99999-8888" e "041...".
 * Devolve null quando não há um número brasileiro plausível (DDD válido e
 * 8 dígitos fixos ou 9 dígitos móveis).
 */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;

  let digits = raw.replace(/\D/g, "");
  if (!digits) return null;

  // Zeros de discagem/operadora não fazem parte do número internacional.
  digits = digits.replace(/^0+/, "");

  let national: string | null = null;
  if (digits.startsWith("55") && (digits.length === 12 || digits.length === 13)) {
    national = digits.slice(2);
  } else if (digits.length === 10 || digits.length === 11) {
    national = digits;
  }

  if (!national) return null;

  const ddd = Number(national.slice(0, 2));
  if (!Number.isInteger(ddd) || ddd < 11) return null;

  const subscriberFirst = national[2] ?? "";
  if (national.length === 11 && subscriberFirst !== "9") return null;
  if (national.length === 10 && !/^[2-5]$/.test(subscriberFirst)) return null;

  return `55${national}`;
}

/** Link `wa.me` com a mensagem já codificada; null quando o telefone é inválido. */
export function whatsappUrl(
  rawPhone: string | null | undefined,
  message: string,
): string | null {
  const phone = normalizePhone(rawPhone);
  if (!phone) return null;
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

/* ------------------------------------------------------------------ */
/* Contexto                                                            */
/* ------------------------------------------------------------------ */

export interface OutreachInput {
  name: string;
  phone: string;
  unitName: string;
  planName: string;
  planValueCents: number;
  className: string | null;
  modality: string | null;
  classSchedule: string | null;
  classWeekday: number | null;
  classStartTime: string | null;
  instructor: string | null;
  riskBand: "high" | "mid" | "low";
  topReason: RiskReason;
  reasons: RiskReason[];
  daysSinceLastVisit: number | null;
  attendance30d: number;
  tenureDays: number;
  valueAtRiskCents: number;
  script: string;
  /** Pack de nicho; default academia para compatibilidade. */
  niche?: NicheConfig;
}

interface Playbook {
  strategy: string | ((input: OutreachInput) => string);
  tone: OutreachTone;
  angle: (input: OutreachInput) => string;
  offer: string | ((input: OutreachInput) => string);
  nextStep: string | ((input: OutreachInput) => string);
  message: (input: OutreachInput) => string;
  objections: (input: OutreachInput) => OutreachObjection[];
}

function resolveCopy(
  value: string | ((input: OutreachInput) => string),
  input: OutreachInput,
): string {
  return typeof value === "function" ? value(input) : value;
}

function vocabulary(input: OutreachInput): NicheVocabulary {
  return (input.niche ?? NICHES.academia).vocabulary;
}

function capitalize(value: string): string {
  return value.length === 0 ? value : `${value[0]?.toUpperCase()}${value.slice(1)}`;
}

/* ------------------------------------------------------------------ */
/* Copy helpers                                                        */
/* ------------------------------------------------------------------ */

function firstName(name: string): string {
  const first = name.trim().split(/\s+/)[0] ?? "";
  return first || "tudo bem";
}

function classPhrase(input: OutreachInput): string {
  if (!input.className) return "";
  const v = vocabulary(input);
  const modality = input.modality ?? input.className;
  const schedule = input.classSchedule ? ` (${input.classSchedule})` : "";
  return ` na ${v.class} de ${modality}${schedule}`;
}

function bestTimeFor(input: OutreachInput): string {
  if (input.classWeekday !== null && input.classStartTime) {
    const day = weekdayLabel(input.classWeekday);
    const time = formatTimeLabel(input.classStartTime);
    return `${day}, 1h antes do horário das ${time} — ou na manhã seguinte, entre 9h e 10h.`;
  }
  return "Terça a quinta, entre 9h e 11h ou entre 17h e 19h.";
}

const COMMON_OBJECTIONS: OutreachObjection[] = [
  {
    objection: "Vou pensar / ainda estou decidindo se continuo",
    response:
      "Tudo bem. Só não quero que você decida no escuro: me dá 10 minutos para eu te mostrar o que muda se você voltar esta semana?",
  },
  {
    objection: "Estou sem tempo",
    response:
      "Entendo. Consigo te encaixar em um horário mais objetivo. Qual dia da semana costuma ser menos corrido para você?",
  },
  {
    objection: "Está caro",
    response:
      "Entendo. Antes de cancelar, deixa eu entender o que está pesando. Talvez o plano atual não seja o mais adequado — a gente ajusta sem você perder o que já conquistou.",
  },
];

function objectionsFor(specific: OutreachObjection[]): OutreachObjection[] {
  return [...specific, ...COMMON_OBJECTIONS].slice(0, 5);
}

/* ------------------------------------------------------------------ */
/* Playbooks por motivo dominante                                      */
/* ------------------------------------------------------------------ */

const PLAYBOOKS: Record<ReasonCode, Playbook> = {
  recency: {
    strategy: "Resgate de rotina",
    tone: "warm",
    angle: (input) =>
      input.daysSinceLastVisit === null
        ? "O aluno nunca teve presença registrada desde a matrícula. A janela de vínculo é curta e o primeiro contato precisa ser acolhedor, não cobrança."
        : `Era presença constante e parou há ${input.daysSinceLastVisit} dias. O silêncio é o primeiro sinal de cancelamento: o contato agora custa uma conversa; depois custa reconquistar.`,
    offer: "Reencaixe em outro horário da mesma modalidade e acompanhamento no primeiro retorno.",
    nextStep: (input) =>
      `Confirmar um horário alternativo e reservar a vaga na ${vocabulary(input).class}.`,
    message: (input) =>
      `Oi, ${firstName(input.name)}! Aqui é da unidade ${input.unitName}. Senti sua falta${classPhrase(input)}. Você vinha com uma rotina boa e sumiu nas últimas semanas — não quero te cobrar nada, só entender o que mudou. Se o horário não estiver ajudando, consigo te encaixar em outra ${vocabulary(input).class} esta semana. Podemos conversar hoje?`,
    objections: () =>
      objectionsFor([
        {
          objection: "Achei que ninguém ia notar",
          response: "Notamos, sim. E é por isso que estou te chamando.",
        },
        {
          objection: "Minha rotina mudou",
          response:
            "Então o problema é o horário, não a atividade. Vamos testar outro horário antes de pensar em cancelar.",
        },
      ]),
  },
  frequency_drop: {
    strategy: "Recuperação de frequência",
    tone: "practical",
    angle: (input) =>
      `A frequência caiu (${input.topReason.detail}) e o aluno continua ativo. É a janela mais barata de recuperação: o vínculo existe, falta só um ajuste de rotina.`,
    offer: (input) =>
      `Retomada de 2 semanas com meta combinada de 2 ${vocabulary(input).practicePlural} por semana e acompanhamento do ${vocabulary(input).instructor}.`,
    nextStep: (input) =>
      `Combinar as duas ${vocabulary(input).practicePlural} da semana e avisar o ${vocabulary(input).instructor} para acompanhar a primeira.`,
    message: (input) =>
      `Oi, ${firstName(input.name)}! Aqui é da unidade ${input.unitName}. Notei que sua frequência caiu (${input.topReason.detail}). Acontece, e dá para resolver antes de virar cancelamento. Quer que eu monte com você uma retomada de 2 semanas, com meta de 2 ${vocabulary(input).practicePlural} por semana e acompanhamento do ${vocabulary(input).instructor}? Se o horário atual não estiver ajudando, te realoco.`,
    objections: (input) =>
      objectionsFor([
        {
          objection: "Minha rotina mudou",
          response:
            "Então o problema é o horário, não a atividade. Vamos trocar de horário antes de pensar em cancelar.",
        },
        {
          objection: "Não estou vendo resultado",
          response: `Justo. Vamos combinar uma meta curta de 2 semanas e o ${vocabulary(input).instructor} acompanha de perto. Se não sentir diferença, a gente revê o plano.`,
        },
      ]),
  },
  payment: {
    strategy: "Acordo de pagamento",
    tone: "direct",
    angle: (input) =>
      `Existe pendência financeira (${input.topReason.detail}). Atraso recorrente costuma anteceder o cancelamento; resolver o pagamento hoje preserva a matrícula e o caixa.`,
    offer: "Acordo de pagamento com data ou parcelamento definido junto, sem interromper a matrícula.",
    nextStep: "Fechar a data/parcelamento e registrar o acordo na ficha do aluno.",
    message: (input) =>
      `Oi, ${firstName(input.name)}! Aqui é da unidade ${input.unitName}. Vi que a mensalidade do seu plano ${input.planName} está com pendência: ${input.topReason.detail}. Antes de qualquer cobrança, quero resolver junto: dá para parcelar ou combinar uma data que caiba no seu mês. Você prefere acertar por aqui ou passar na unidade para conversarmos?`,
    objections: () =>
      objectionsFor([
        {
          objection: "Estou sem dinheiro agora",
          response:
            "Vamos combinar uma data realista, não uma cobrança impossível. Qual dia do mês funciona para você?",
        },
        {
          objection: "Achei que já tinha pago",
          response:
            "Pode ser um desencontro de registro. Me diz a data e a forma de pagamento que eu confiro aqui com você.",
        },
      ]),
  },
  tenure: {
    strategy: "Acolhimento de novo aluno",
    tone: "warm",
    angle: (input) =>
      `Aluno novo (${input.tenureDays} dias). A fase de adaptação concentra desistências; um contato próximo evita que a falta de resultado vire cancelamento.`,
    offer: (input) =>
      `Sessão de ajuste de plano com o ${vocabulary(input).instructor} e revisão do horário para a rotina atual.`,
    nextStep: (input) =>
      `Agendar a conversa com o ${vocabulary(input).instructor} e revisar o plano.`,
    message: (input) =>
      `Oi, ${firstName(input.name)}! Aqui é da unidade ${input.unitName}. Você começou há ${input.tenureDays} dias e essa é justamente a fase em que a rotina costuma apertar. Quero te ajudar a encaixar o plano na semana: uma conversa rápida com o ${vocabulary(input).instructor} e um ajuste de horário, se precisar. Consigo te esperar amanhã ou quinta?`,
    objections: (input) =>
      objectionsFor([
        {
          objection: "Ainda estou me adaptando",
          response:
            "Normal. Vamos ajustar frequência e horário para o seu ritmo, sem pressa.",
        },
        {
          objection: "Não sei se é para mim",
          response: `Vamos descobrir juntos nesta semana. Uma conversa com o ${vocabulary(input).instructor} e duas sessões já mostram muita coisa.`,
        },
      ]),
  },
  schedule_change: {
    strategy: "Reencaixe de horário",
    tone: "practical",
    angle: () =>
      "Houve mudança de horário ou matrícula recente. O aluno sinalizou que a rotina mudou; realocar é mais simples do que reconquistar.",
    offer: (input) =>
      `Realocação para uma ${vocabulary(input).class} compatível com a nova rotina, com uma sessão de transição.`,
    nextStep: (input) =>
      `Enviar duas opções de ${vocabulary(input).class} e confirmar a realocação.`,
    message: (input) =>
      `Oi, ${firstName(input.name)}! Aqui é da unidade ${input.unitName}. Vi que você precisou mexer no horário. Para não perder o ritmo, consigo te realocar para uma ${vocabulary(input).class} que combine com a sua nova rotina. Você está mais livre no começo da manhã ou à noite?`,
    objections: () =>
      objectionsFor([
        {
          objection: "Não consigo mais no horário antigo",
          response:
            "Perfeito, é justamente o que quero resolver. Tenho opções em outros dias e horários.",
        },
        {
          objection: "Vou esperar minha rotina estabilizar",
          response:
            "Entendo. Só não deixe a pausa virar cancelamento: me diz um dia possível e eu seguro uma vaga para você.",
        },
      ]),
  },
  assessment: {
    strategy: (input) => `${capitalize(vocabulary(input).assessment)} pendente`,
    tone: "direct",
    angle: (input) =>
      `${capitalize(vocabulary(input).assessment)} está pendente (${input.topReason.detail}). Sem essa etapa o aluno perde percepção de progresso e o plano perde ancoragem.`,
    offer: (input) =>
      `Agendar ${vocabulary(input).assessment} nesta semana, com ajuste do plano.`,
    nextStep: (input) =>
      `Agendar ${vocabulary(input).assessment} e confirmar presença no dia anterior.`,
    message: (input) =>
      `Oi, ${firstName(input.name)}! Aqui é da unidade ${input.unitName}. ${capitalize(vocabulary(input).assessment)} está pendente: ${input.topReason.detail}. Sem essa etapa, o plano perde ajuste e você perde a chance de ver o progresso. Consigo encaixar você esta semana, no horário que for melhor. Prefere antes ou depois?`,
    objections: () =>
      objectionsFor([
        {
          objection: "Não vejo diferença",
          response:
            "É exatamente por isso que essa etapa importa: ela mostra o ajuste necessário para você sentir resultado.",
        },
        {
          objection: "Vou marcar depois",
          response:
            "Deixa eu já reservar um horário com você. Se precisar remarcar, a gente remarca — mas não fica sem data.",
        },
      ]),
  },
  combo: {
    strategy: "Contenção combinada",
    tone: "urgent",
    angle: () =>
      "Pagamento em aberto e queda de frequência ao mesmo tempo. É o perfil de maior risco e maior valor: exige uma conversa única, não duas cobranças separadas.",
    offer: "Uma conversa única: acordo de pagamento + retomada de frequência com horário novo.",
    nextStep: "Fechar o acordo de pagamento e já sair com o novo horário marcado.",
    message: (input) =>
      `Oi, ${firstName(input.name)}! Aqui é da unidade ${input.unitName}. Percebi duas coisas juntas: você parou de vir e a mensalidade ficou em aberto. Isso normalmente é rotina apertada, não desistência. Quero resolver os dois em uma conversa só: um acordo para o pagamento e um horário novo para voltar. Podemos falar hoje?`,
    objections: () =>
      objectionsFor([
        {
          objection: "Vou cancelar",
          response:
            "Antes disso, me deixa resolver os dois pontos que estão pesando. Se não fizer sentido depois, você decide com calma.",
        },
        {
          objection: "Não consigo pagar e ainda estou sem tempo",
          response:
            "Então vamos tratar os dois juntos: uma data realista para o pagamento e um horário que caiba na sua semana. Sem cobrança dupla.",
        },
      ]),
  },
};

/* ------------------------------------------------------------------ */
/* Follow-up e campanha                                                */
/* ------------------------------------------------------------------ */

function followUpFor(input: OutreachInput): string[] {
  const classHint = input.classSchedule
    ? `no dia da atividade (${input.classSchedule})`
    : "em horário comercial";

  return [
    "D+2 — Se não responder, envie um áudio de 20 segundos retomando a mesma oferta. Não repita o texto.",
    `D+5 — Ligue ${classHint} e convide para um horário específico, com dia e hora.`,
    "D+7 — Encerre o ciclo: registre retorno, recusa ou reencaixe na ficha. Sem resposta, marque e volte na próxima semana.",
  ];
}

function reasonSummary(items: QueueItem[]): OutreachReasonSummary[] {
  const map = new Map<ReasonCode, OutreachReasonSummary>();

  for (const item of items) {
    const current = map.get(item.topReason.code);
    if (current) {
      current.students += 1;
      current.valueAtRiskCents += item.valueAtRiskCents;
      continue;
    }
    map.set(item.topReason.code, {
      code: item.topReason.code,
      label: item.topReason.label,
      students: 1,
      valueAtRiskCents: item.valueAtRiskCents,
    });
  }

  return [...map.values()].sort((a, b) => b.valueAtRiskCents - a.valueAtRiskCents);
}

export function campaignFrom(items: QueueItem[]): OutreachCampaign {
  const totalValueAtRiskCents = items.reduce((sum, item) => sum + item.valueAtRiskCents, 0);
  const byReason = reasonSummary(items);
  const top = byReason[0];

  const headline =
    items.length === 0
      ? "Nenhum aluno de alto ou médio risco no momento. Boa semana."
      : top
        ? `${items.length} ${items.length === 1 ? "aluno mapeado" : "alunos mapeados"}, ${formatBRL(totalValueAtRiskCents)} em jogo. Maior exposição: ${top.label.toLowerCase()} (${formatBRL(top.valueAtRiskCents)}).`
        : `${items.length} alunos mapeados, ${formatBRL(totalValueAtRiskCents)} em jogo.`;

  return {
    totalStudents: items.length,
    totalValueAtRiskCents,
    byReason,
    headline,
    steps: [
      {
        day: "Hoje, 9h",
        title: "Mensagens prontas",
        detail:
          "Abra cada ficha, revise a mensagem e envie pelo WhatsApp. Não espere resposta para seguir para o próximo.",
      },
      {
        day: "Hoje, 17h",
        title: "Ligações de reforço",
        detail:
          "Ligue para os casos de pagamento combinado e para quem visualizou e não respondeu.",
      },
      {
        day: "D+2",
        title: "Retomada leve",
        detail: "Áudio curto ou mensagem com uma opção concreta de horário.",
      },
      {
        day: "D+5",
        title: "Convite para aula",
        detail: "Convide para uma aula específica, com dia e hora, e confirme a presença.",
      },
      {
        day: "D+7",
        title: "Fechamento do ciclo",
        detail:
          "Registre retorno, recusa ou reencaixe na ficha e recalcule a próxima semana.",
      },
    ],
  };
}

/* ------------------------------------------------------------------ */
/* Construção                                                          */
/* ------------------------------------------------------------------ */

export function buildOutreach(input: OutreachInput): OutreachPlan {
  const playbook = PLAYBOOKS[input.topReason.code] ?? PLAYBOOKS.recency;
  const message = playbook.message(input);
  const url = whatsappUrl(input.phone, message);

  return {
    channel: url ? "whatsapp" : "ligacao",
    strategy: resolveCopy(playbook.strategy, input),
    angle: playbook.angle(input),
    offer: resolveCopy(playbook.offer, input),
    nextStep: resolveCopy(playbook.nextStep, input),
    bestTime: bestTimeFor(input),
    objections: playbook.objections(input),
    whatsappMessage: message,
    whatsappUrl: url,
    callScript:
      input.script.trim() ||
      "Puxe conversa pelo motivo acima e confirme o melhor horário desta semana.",
    followUp: followUpFor(input),
    tone: playbook.tone,
  };
}
