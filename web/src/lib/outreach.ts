import type { QueueItem } from "@shared/contracts";

const DAY_MS = 86_400_000;

/** Dias corridos desde o último contato registrado. */
export function daysSinceContact(item: QueueItem): number | null {
  if (!item.lastAction) return null;
  const [year, month, day] = item.lastAction.createdAt.slice(0, 10).split("-").map(Number);
  if (!year || !month || !day) return null;

  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const then = Date.UTC(year, month - 1, day);
  return Math.max(0, Math.round((today - then) / DAY_MS));
}

/**
 * Contato feito há 2+ dias sem retorno/recusa. É a fila que mais importa:
 * abrir WhatsApp e não registrar o envio também cai aqui no dia seguinte.
 */
export function needsFollowUp(item: QueueItem, minDays = 2): boolean {
  const action = item.lastAction;
  if (!action) return false;
  if (action.outcome === "returned" || action.outcome === "refused") return false;
  const days = daysSinceContact(item);
  return days !== null && days >= minDays;
}

export function followUpLabel(item: QueueItem): string {
  const days = daysSinceContact(item);
  if (days === null) return "sem contato registrado";
  if (days === 0) return "contato hoje";
  if (days === 1) return "contato ontem";
  return `há ${days} dias sem retorno`;
}
