import { differenceInCalendarDays, format, isValid } from "date-fns";
import { ptBR } from "date-fns/locale";
import type { ActionKind, ActionOutcome, RiskBand } from "@shared/contracts";

const BRL = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const BRL_CENTS = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Datas chegam como ISO (`2026-11-23T07:00:00Z`) ou como datetime do SQLite
 * (`2026-11-23 07:00:00`). Normalizamos antes de interpretar.
 */
export function parseDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  // Datas sem hora (`2026-11-26`) representam um dia civil. `new Date(str)`
  // as interpreta como meia-noite UTC; no fuso do Brasil isso vira o dia
  // anterior. Montamos a data no fuso local para exibir o dia correto.
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (dateOnly) {
    const [, year, month, day] = dateOnly;
    const date = new Date(Number(year), Number(month) - 1, Number(day));
    return isValid(date) ? date : null;
  }

  const normalized =
    trimmed.includes("T") || trimmed.includes(" ") ? trimmed.replace(" ", "T") : trimmed;
  const date = new Date(normalized);
  return isValid(date) ? date : null;
}

/** `R$ 1.480` quando inteiro, `R$ 149,90` quando houver centavos. */
export function formatBRL(cents: number | null | undefined): string {
  if (cents === null || cents === undefined || Number.isNaN(cents)) return "—";
  const rounded = Math.round(cents);
  return rounded % 100 === 0 ? BRL.format(rounded / 100) : BRL_CENTS.format(rounded / 100);
}

export function formatNumber(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

export function formatPct(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return `${formatNumber(value, digits)}%`;
}

export function formatSignedPct(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  const prefix = value > 0 ? "+" : "";
  return `${prefix}${formatNumber(value, digits)}%`;
}

export function formatPoints(value: number | null | undefined): string {
  return `${formatNumber(value ?? 0)} pts`;
}

export function capitalize(value: string): string {
  return value.length === 0 ? value : value.charAt(0).toUpperCase() + value.slice(1);
}

export function formatDateLong(value: string | Date | null | undefined): string {
  const date = typeof value === "string" || value === null || value === undefined ? parseDate(value as string) : value;
  if (!date) return "—";
  return capitalize(format(date, "EEEE, d 'de' MMMM", { locale: ptBR }));
}

export function formatDateShort(value: string | Date | null | undefined): string {
  const date = typeof value === "string" || value === null || value === undefined ? parseDate(value as string) : value;
  if (!date) return "—";
  return format(date, "dd/MM/yyyy");
}

export function formatDayMonth(value: string | Date | null | undefined): string {
  const date = typeof value === "string" || value === null || value === undefined ? parseDate(value as string) : value;
  if (!date) return "—";
  return format(date, "d 'de' MMM", { locale: ptBR });
}

export function formatWeekdayShort(value: string | Date | null | undefined): string {
  const date = typeof value === "string" || value === null || value === undefined ? parseDate(value as string) : value;
  if (!date) return "—";
  return capitalize(format(date, "EEE", { locale: ptBR }).replace(".", ""));
}

export function daysSince(value: string | null | undefined): number | null {
  const date = parseDate(value);
  if (!date) return null;
  return Math.max(0, differenceInCalendarDays(new Date(), date));
}

/** "hoje", "ontem", "há 23 dias"; depois de 30 dias, data absoluta. */
export function relativeDay(value: string | null | undefined): string {
  const date = parseDate(value);
  if (!date) return "—";
  const diff = differenceInCalendarDays(new Date(), date);
  if (diff === 0) return "hoje";
  if (diff === 1) return "ontem";
  if (diff === -1) return "amanhã";
  if (diff > 1 && diff <= 30) return `há ${diff} dias`;
  if (diff < -1 && diff >= -30) return `em ${Math.abs(diff)} dias`;
  return formatDateShort(date);
}

/** "há 12 min", "há 3 h", "há 2 dias" — para carimbos de sincronização. */
export function relativeTime(value: string | null | undefined): string {
  const date = parseDate(value);
  if (!date) return "—";
  const diffSeconds = Math.round((Date.now() - date.getTime()) / 1000);
  if (diffSeconds < 45) return "agora";
  if (diffSeconds < 3600) return `há ${Math.max(1, Math.round(diffSeconds / 60))} min`;
  if (diffSeconds < 86400) return `há ${Math.max(1, Math.round(diffSeconds / 3600))} h`;
  const days = differenceInCalendarDays(new Date(), date);
  if (days <= 30) return `há ${days} ${days === 1 ? "dia" : "dias"}`;
  return formatDateShort(date);
}

export function initialsFromName(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function phoneHref(phone: string | null | undefined): string {
  if (!phone) return "";
  const digits = phone.replace(/\D/g, "");
  if (!digits) return "";
  return `tel:+${digits.startsWith("55") ? digits : `55${digits}`}`;
}

export function formatPhone(phone: string | null | undefined): string {
  return phone?.trim() || "—";
}

export function formatTenure(days: number | null | undefined): string {
  if (days === null || days === undefined) return "—";
  if (days < 45) return `${days} ${days === 1 ? "dia" : "dias"}`;
  const months = Math.round(days / 30.44);
  if (months < 24) return `${months} ${months === 1 ? "mês" : "meses"}`;
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return rest === 0 ? `${years} ${years === 1 ? "ano" : "anos"}` : `${years}a ${rest}m`;
}

export function plural(count: number, singular: string, pluralForm?: string): string {
  return count === 1 ? singular : pluralForm ?? `${singular}s`;
}

export function formatSchedule(weekdayLabel: string | null | undefined, startTime: string): string {
  return weekdayLabel ? `${weekdayLabel}, ${startTime}` : startTime;
}

export const RISK_LABEL: Record<RiskBand, string> = {
  high: "Alto",
  mid: "Médio",
  low: "Baixo",
};

export const RISK_RANK: Record<RiskBand, number> = { high: 0, mid: 1, low: 2 };

export const RISK_COLOR: Record<RiskBand, string> = {
  high: "#c8443c",
  mid: "#c98a00",
  low: "#1b8a5a",
};

export const OUTCOME_LABEL: Record<ActionOutcome, string> = {
  pending: "Pendente",
  reached: "Falou com o aluno",
  returned: "Retornou",
  refused: "Recusou",
  no_answer: "Sem resposta",
};

export const OUTCOME_SHORT: Record<ActionOutcome, string> = {
  pending: "Pendente",
  reached: "Ligou",
  returned: "Retornou",
  refused: "Recusou",
  no_answer: "Sem resposta",
};

export type StatusTone = "neutral" | "positive" | "warning" | "danger" | "brand";

export const OUTCOME_TONE: Record<ActionOutcome, StatusTone> = {
  pending: "neutral",
  reached: "brand",
  returned: "positive",
  refused: "danger",
  no_answer: "warning",
};

export const ACTION_KIND_LABEL: Record<ActionKind, string> = {
  call: "Ligação",
  whatsapp: "WhatsApp",
  email: "E-mail",
  visit: "Visita",
};

export const PAYMENT_STATUS_LABEL: Record<"paid" | "late" | "open", string> = {
  paid: "Pago",
  late: "Em atraso",
  open: "Em aberto",
};
