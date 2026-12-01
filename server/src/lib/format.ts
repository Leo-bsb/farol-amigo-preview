/** Helpers de data, número e moeda — todos server-side e determinísticos. */

import { localDateKey } from "./timezone.js";

export const MS_DAY = 86_400_000;
const DEFAULT_TIMEZONE = "America/Sao_Paulo";

function appTimezone(): string {
  return process.env.APP_TIMEZONE?.trim() || DEFAULT_TIMEZONE;
}

export const WEEKDAYS_LONG = [
  "Domingo",
  "Segunda",
  "Terça",
  "Quarta",
  "Quinta",
  "Sexta",
  "Sábado",
] as const;

export const WEEKDAYS_SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"] as const;

export const MONTHS_SHORT = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
] as const;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function toUtc(iso: string): number {
  const [year, month, day] = iso.slice(0, 10).split("-").map(Number);
  return Date.UTC(year, month - 1, day);
}

/** Data local de hoje no fuso da aplicação (padrão: America/Sao_Paulo). */
export function todayISO(): string {
  return localDateKey(new Date(), appTimezone());
}

export function nowISO(): string {
  return new Date().toISOString();
}

export function isValidISODate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function addDays(iso: string, days: number): string {
  return new Date(toUtc(iso) + days * MS_DAY).toISOString().slice(0, 10);
}

/** Dias de `from` até `to` (positivo quando `to` é depois). */
export function diffDays(from: string, to: string): number {
  return Math.round((toUtc(to) - toUtc(from)) / MS_DAY);
}

export function daysAgoISO(days: number, reference = todayISO()): string {
  return addDays(reference, -days);
}

export function weekdayIndex(iso: string): number {
  return new Date(toUtc(iso)).getUTCDay();
}

export function weekdayLabel(weekday: number, short = false): string {
  const labels = short ? WEEKDAYS_SHORT : WEEKDAYS_LONG;
  return labels[weekday] ?? labels[0];
}

/** "19:00" → "19h"; "19:30" → "19h30". */
export function formatTimeLabel(time: string): string {
  const [hour, minute = "00"] = time.split(":");
  const h = String(Number(hour));
  return minute === "00" ? `${h}h` : `${h}h${minute}`;
}

/** Número decimal com vírgula pt-BR. */
export function formatDecimal(value: number, digits = 1): string {
  return value.toFixed(digits).replace(".", ",");
}

export function formatBRL(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

/** "2026-11-26" → "26/11/2026". */
export function formatDateBR(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split("-");
  return `${day}/${month}/${year}`;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? parts[parts.length - 1]?.[0] ?? "" : "";
  return `${first}${last}`.toUpperCase();
}

export interface MonthRange {
  key: string;
  label: string;
  start: string;
  end: string;
}

/** Últimos `count` meses (inclui o mês corrente), do mais antigo para o mais novo. */
export function monthSequence(count: number, endISO = todayISO()): MonthRange[] {
  const [year, month] = endISO.split("-").map(Number);
  const ranges: MonthRange[] = [];
  for (let offset = count - 1; offset >= 0; offset -= 1) {
    const cursor = new Date(Date.UTC(year, month - 1 - offset, 1));
    const next = new Date(Date.UTC(year, month - offset, 1));
    const start = cursor.toISOString().slice(0, 10);
    const end = addDays(next.toISOString().slice(0, 10), -1);
    ranges.push({
      key: start.slice(0, 7),
      label: MONTHS_SHORT[cursor.getUTCMonth()] ?? "",
      start,
      end,
    });
  }
  return ranges;
}

/** Segmenta os últimos `days` dias em semanas (do mais antigo para o mais novo). */
export function weekSequence(days: number, endISO = todayISO()): { label: string; start: string; end: string }[] {
  const weeks: { label: string; start: string; end: string }[] = [];
  const total = Math.max(1, Math.ceil(days / 7));
  for (let index = total - 1; index >= 0; index -= 1) {
    const end = addDays(endISO, -index * 7);
    const start = addDays(end, -6);
    weeks.push({ label: `Sem ${total - index}`, start, end });
  }
  return weeks;
}

/** Aceita DD/MM/AAAA, AAAA-MM-DD e DD-MM-AAAA. */
export function parseDateInput(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;

  const br = value.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (br) {
    const [, day, month, year] = br;
    const iso = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
    return isValidISODate(iso) ? iso : null;
  }

  const isoMatch = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoMatch) {
    const [, year, month, day] = isoMatch;
    const iso = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
    return isValidISODate(iso) ? iso : null;
  }

  return null;
}

/** Aceita 149, 149,90, R$ 149,90, 1.149,90 e 149.90. */
export function parseMoneyToCents(raw: string): number | null {
  const cleaned = raw.replace(/[^\d.,-]/g, "").trim();
  if (!cleaned) return null;

  let normalized = cleaned;
  const lastComma = cleaned.lastIndexOf(",");
  const lastDot = cleaned.lastIndexOf(".");

  if (lastComma >= 0 && lastDot >= 0) {
    if (lastComma > lastDot) {
      normalized = cleaned.replace(/\./g, "").replace(",", ".");
    } else {
      normalized = cleaned.replace(/,/g, "");
    }
  } else if (lastComma >= 0) {
    normalized = cleaned.replace(",", ".");
  } else if (lastDot >= 0) {
    const decimals = cleaned.length - lastDot - 1;
    normalized = decimals === 3 ? cleaned.replace(/\./g, "") : cleaned;
  }

  const value = Number(normalized);
  if (!Number.isFinite(value) || value < 0) return null;
  return Math.round(value * 100);
}

export function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ".")
    .replace(/^\.+|\.+$/g, "");
}
