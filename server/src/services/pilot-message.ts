/**
 * Gerador do kit piloto de abordagem para academias.
 *
 * Puro de propósito: recebe os números do prospect e devolve WhatsApp,
 * follow-up e e-mail. Nenhum dado real é persistido.
 */

import { formatBRL, formatDecimal } from "../lib/format.js";

export interface PilotInput {
  academy: string;
  contact: string;
  city?: string;
  students: number;
  ticketCents: number;
  churnPct: number;
  /** Mensalidade do plano Farol usada no cálculo de payback. */
  planCents?: number;
}

export interface PilotMetrics {
  lostStudents: number;
  lostRevenueCents: number;
  studentsToPay: number;
  coveragePct: number;
}

export interface PilotKit {
  input: PilotInput;
  metrics: PilotMetrics;
  whatsapp: string;
  followUp: string;
  emailSubject: string;
  emailBody: string;
  oneLiner: string;
}

function safeNumber(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : fallback;
}

function studentLabel(value: number): string {
  return Number.isInteger(value)
    ? String(Math.round(value))
    : formatDecimal(value, 1);
}

export function buildPilotKit(input: PilotInput): PilotKit {
  const academy = input.academy.trim() || "sua academia";
  const contact = input.contact.trim() || "tudo bem";
  const city = input.city?.trim();
  const students = Math.max(1, Math.round(safeNumber(input.students, 300)));
  const ticketCents = Math.max(100, Math.round(safeNumber(input.ticketCents, 14_900)));
  const churnPct = Math.min(30, Math.max(0.5, safeNumber(input.churnPct, 4)));
  const planCents = Math.max(100, Math.round(safeNumber(input.planCents, 29_700)));

  const lostStudents = (students * churnPct) / 100;
  const lostRevenueCents = Math.round(lostStudents * ticketCents);
  const studentsToPay = Math.max(1, Math.ceil(planCents / ticketCents));
  const coveragePct = Math.min(100, Math.round((ticketCents / planCents) * 100));

  const cityLine = city ? ` em ${city}` : "";
  const lostStudentsLabel = studentLabel(lostStudents);
  const lostRevenue = formatBRL(lostRevenueCents);
  const ticket = formatBRL(ticketCents);
  const churn = formatDecimal(churnPct, 1);
  const plan = formatBRL(planCents);

  const metrics: PilotMetrics = {
    lostStudents,
    lostRevenueCents,
    studentsToPay,
    coveragePct,
  };

  const whatsapp = `Oi, ${contact}! Tudo bem? Sou do Farol Amigo.

Estou conversando com academias${cityLine} sobre um problema que quase ninguém vê a tempo: o aluno raramente cancela de repente. Ele some devagar. Quando o financeiro percebe, já são 2 ou 3 meses de mensalidade perdida.

Com ${students} alunos e um churn de ${churn}% ao mês, a conta fica perto de ${lostStudentsLabel} alunos e ${lostRevenue} saindo por mês. O Farol cruza frequência, pagamento e treino para mostrar toda semana quem está prestes a sair, por quê, quanto está em jogo e o que fazer.

Quem fala com o aluno é você; o Farol só prepara a lista e a mensagem. Faz sentido eu te mostrar em 15 minutos como ficaria com os números da ${academy}?`;

  const followUp = `Oi, ${contact}! Passando para retomar.

Separei um exemplo de como o Farol olharia a ${academy}: alunos com frequência caindo, mensalidade em aberto e treino vencido, com o impacto em R$ e a ação sugerida para cada caso.

Se fizer sentido, te mostro em 15 minutos. Prefere terça ou quinta?`;

  const emailSubject = `Antecipar cancelamento na ${academy}: ${lostStudentsLabel} alunos e ${lostRevenue}/mês`;

  const emailBody = `Oi, ${contact},

Tudo bem? Sou do Farol Amigo.

O aluno raramente cancela de repente. Ele para de vir, adia o treino, atrasa a mensalidade e some. Quando o cancelamento aparece, o caixa já perdeu 2 ou 3 meses.

Com ${students} alunos e churn de ${churn}% ao mês, a ${academy} perde por volta de ${lostStudentsLabel} alunos e ${lostRevenue} por mês. O Farol transforma frequência, pagamentos e acompanhamento de treino em uma lista curta de problemas:

- quem está prestes a cancelar e por quê;
- quanto está em jogo em R$;
- qual aluno está com mensalidade ou treino travado;
- o que fazer, com dono e prazo.

Funciona ao lado do sistema que você já usa: importação por CSV, sem trocar de ERP e sem mandar mensagem automática para o aluno. Quem fala é você; o Farol prepara a lista e a mensagem.

Se fizer sentido, posso fazer um diagnóstico de 30 minutos com uma amostra da sua base e te mostrar os primeiros problemas antes de qualquer contrato.

Você teria 15 minutos na terça ou quinta?

Abraço,
Equipe Farol Amigo`;

  const oneLiner = `Com ${students} alunos, churn de ${churn}% e ticket de ${ticket}, a ${academy} perde cerca de ${lostStudentsLabel} alunos e ${lostRevenue}/mês. O Farol antecipa quem vai sair, quanto está em jogo e o que fazer.`;

  return {
    input: { ...input, academy, contact, city },
    metrics,
    whatsapp,
    followUp,
    emailSubject,
    emailBody,
    oneLiner,
  };
}

export const PILOT_PLAN_NOTE = (planCents: number, ticketCents: number): string => {
  const plan = formatBRL(planCents);
  const ticket = formatBRL(ticketCents);
  const needed = Math.max(1, Math.ceil(planCents / Math.max(1, ticketCents)));
  return `O plano custa ${plan}/mês. Com ticket de ${ticket}, ${needed} aluno(s) recuperado(s) no mês já pagam o Farol.`;
};
