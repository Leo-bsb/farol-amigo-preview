import { getDb } from "../db/client.js";
import { weekdayLabel } from "../lib/format.js";
import { localDateKey, localParts } from "../lib/timezone.js";
import { getEmailSettings, sendWeeklyDigest } from "./email.js";

const TICK_MS = 60_000;

let timer: ReturnType<typeof setInterval> | null = null;
let ticking = false;
const dispatchedMinutes = new Set<string>();

export function schedulerEnabled(): boolean {
  return (process.env.SCHEDULER ?? "").toLowerCase() !== "off";
}

function humanize(ms: number): string {
  const totalMinutes = Math.max(0, Math.round(ms / 60_000));
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;

  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (days === 0 && minutes > 0) parts.push(`${minutes}m`);
  return parts.length > 0 ? `em ${parts.join(" ")}` : "agora";
}

interface OrgRow {
  org_id: string;
  name: string;
}

function listOrgs(): OrgRow[] {
  return getDb()
    .prepare(
      `SELECT es.org_id, o.name
         FROM email_settings es
         JOIN organizations o ON o.id = es.org_id
        ORDER BY o.name ASC`,
    )
    .all() as unknown as OrgRow[];
}

/** Uma linha por organização no boot, com a próxima execução e a distância até ela. */
export function logSchedulerPlan(now: Date = new Date()): void {
  for (const org of listOrgs()) {
    try {
      const settings = getEmailSettings(org.org_id, now);
      const weekday = weekdayLabel(settings.weekday, false).toLowerCase();
      const time = `${String(settings.hour).padStart(2, "0")}:00`;

      if (!settings.enabled) {
        console.log(`E-mail semanal: ${weekday} ${time} — desativado (${org.name})`);
        continue;
      }

      const next = settings.nextSendAt ? new Date(settings.nextSendAt) : null;
      const relative = next ? humanize(next.getTime() - now.getTime()) : "sem data";
      console.log(`E-mail semanal: próxima ${weekday} ${time} (${relative}) — ${org.name}`);
    } catch (error) {
      console.error(`E-mail semanal: não foi possível calcular o próximo envio de ${org.name}:`, error);
    }
  }
}

/**
 * Um tick do agendador. Exportado para o teste provar as duas proteções:
 * `last_sent_at` do mesmo dia local e o mesmo minuto já disparado.
 */
export async function runSchedulerTick(now: Date = new Date()): Promise<void> {
  if (ticking) return;
  ticking = true;

  try {
    const rows = getDb()
      .prepare(
        `SELECT es.org_id, o.name
           FROM email_settings es
           JOIN organizations o ON o.id = es.org_id
          WHERE es.enabled = 1`,
      )
      .all() as unknown as OrgRow[];

    for (const org of rows) {
      try {
        const settings = getEmailSettings(org.org_id, now);
        if (!settings.enabled) continue;

        const parts = localParts(now, settings.timezone);
        if (parts.weekday !== settings.weekday || parts.hour !== settings.hour) continue;

        const dayKey = localDateKey(now, settings.timezone);
        if (
          settings.lastSentAt &&
          localDateKey(new Date(settings.lastSentAt), settings.timezone) === dayKey
        ) {
          continue;
        }

        const minuteKey = `${org.org_id}:${dayKey}T${String(parts.hour).padStart(2, "0")}:${String(
          parts.minute,
        ).padStart(2, "0")}`;
        if (dispatchedMinutes.has(minuteKey)) continue;
        dispatchedMinutes.add(minuteKey);

        const response = await sendWeeklyDigest(org.org_id);
        if (response.log.status === "failed") {
          console.error(
            `[scheduler] ${org.name}: envio falhou — ${response.log.error ?? "erro desconhecido"}`,
          );
        } else {
          console.log(
            `[scheduler] ${org.name}: ${
              response.log.status === "preview" ? "prévia gravada em disco" : "e-mail enviado"
            } (${response.log.itemCount} itens)`,
          );
        }
      } catch (error) {
        console.error(`[scheduler] Falha ao processar ${org.name}:`, error);
      }
    }
  } finally {
    ticking = false;
  }
}

export function startScheduler(): void {
  if (!schedulerEnabled()) {
    console.log("Agendador de e-mail desligado (SCHEDULER=off).");
    return;
  }
  if (timer) return;

  logSchedulerPlan();
  timer = setInterval(() => {
    void runSchedulerTick().catch((error: unknown) => {
      console.error("[scheduler] tick falhou:", error);
    });
  }, TICK_MS);
}

export function stopScheduler(): void {
  if (!timer) return;
  clearInterval(timer);
  timer = null;
}
