/**
 * Prova as duas proteções do agendador do e-mail de segunda.
 *
 * Roda contra um banco temporário (FAROL_DB_PATH), com seed completo, e força
 * weekday/hour para um horário sintético de hoje. Dois ticks em minutos
 * diferentes (mesmo dia/hora) devem gerar apenas um disparo por organização;
 * dois ticks no mesmo minuto também.
 *
 * Uso: npx tsx server/scripts/test-scheduler.ts
 */

import { readFileSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";

const outboxDir = join(process.cwd(), "server", "data", "outbox");

function outboxFiles(): Set<string> {
  try {
    return new Set(readdirSync(outboxDir));
  } catch {
    return new Set();
  }
}

const beforeOutbox = outboxFiles();

const dbPath = join(
  process.env.TEMP ?? process.cwd(),
  `farol-scheduler-${Date.now()}-${Math.random().toString(16).slice(2)}.db`,
);

process.env.FAROL_DB_PATH = dbPath;
process.env.SCHEDULER = "off";
delete process.env.RESEND_API_KEY;

const { closeDb, getDb, migrate } = await import("../src/db/client.js");
const { runSeed } = await import("../src/db/seed.js");
const { getEmailSettings, listEmailLog, updateEmailSettings } = await import(
  "../src/services/email.js"
);
const { runSchedulerTick } = await import("../src/services/scheduler.js");
const { localParts, zonedTimeToUtc } = await import("../src/lib/timezone.js");

const TZ = "America/Sao_Paulo";
const ORG = "acad-movimento";
const ORG_2 = "idiomas-horizonte";

let failures = 0;

function check(name: string, condition: boolean, detail: string): void {
  if (condition) {
    console.log(`PASS  ${name} — ${detail}`);
    return;
  }
  failures += 1;
  console.log(`FAIL  ${name} — ${detail}`);
}

function logCount(orgId: string): number {
  const row = getDb()
    .prepare("SELECT COUNT(*) AS total FROM email_log WHERE org_id = ?")
    .get(orgId) as unknown as { total: number };
  return Number(row.total);
}

try {
  migrate();
  runSeed({ announce: false });

  const settingsRows = getDb()
    .prepare("SELECT org_id, enabled, weekday, hour, timezone FROM email_settings ORDER BY org_id")
    .all() as unknown as {
    org_id: string;
    enabled: number;
    weekday: number;
    hour: number;
    timezone: string;
  }[];

  check(
    "seed cria email_settings para as 2 organizações",
    settingsRows.length === 2 &&
      settingsRows.every(
        (row) =>
          row.enabled === 1 &&
          row.weekday === 1 &&
          row.hour === 7 &&
          row.timezone === "America/Sao_Paulo",
      ),
    settingsRows.map((row) => row.org_id).join(", "),
  );

  const now = new Date();
  const today = localParts(now, TZ);
  const target = zonedTimeToUtc(today.year, today.month, today.day, 10, 0, TZ);
  const syntacticWeekday = localParts(target, TZ).weekday;

  updateEmailSettings(ORG, { weekday: syntacticWeekday, hour: 10 }, target);
  updateEmailSettings(ORG_2, { weekday: syntacticWeekday, hour: 10 }, target);

  const before = logCount(ORG);
  const tickOne = new Date(target.getTime() + 5_000);
  const tickTwo = new Date(target.getTime() + 65_000);

  await runSchedulerTick(tickOne);
  const afterFirst = logCount(ORG);
  check(
    "primeiro tick no horário configurado dispara",
    afterFirst === before + 1,
    `${before} → ${afterFirst} registros em email_log`,
  );

  await runSchedulerTick(tickTwo);
  const afterSecond = logCount(ORG);
  check(
    "segundo tick em outro minuto do mesmo dia não dispara",
    afterSecond === afterFirst,
    `${afterFirst} → ${afterSecond} registros (lastSentAt do dia bloqueia)`,
  );

  const settings = getEmailSettings(ORG, target);
  check(
    "lastSentAt gravado após o envio",
    settings.lastSentAt !== null,
    settings.lastSentAt ?? "nulo",
  );

  const logs = listEmailLog(ORG, 5);
  const log = logs[0];
  check(
    "log do disparo é preview com 5 itens",
    log !== undefined && log.status === "preview" && log.provider === "preview" && log.itemCount === 5,
    log ? `${log.status}/${log.provider}, ${log.itemCount} itens` : "sem log",
  );

  const beforeSameMinute = logCount(ORG_2);
  // Libera a guarda diária para isolar a proteção de reentrância do mesmo minuto.
  getDb()
    .prepare("UPDATE email_settings SET last_sent_at = NULL WHERE org_id = ?")
    .run(ORG_2);
  const tickSameMinute = new Date(target.getTime() + 125_000);
  await runSchedulerTick(tickSameMinute);
  await runSchedulerTick(tickSameMinute);
  const afterSameMinute = logCount(ORG_2);
  check(
    "dois ticks no mesmo minuto disparam uma vez",
    afterSameMinute === beforeSameMinute + 1,
    `${beforeSameMinute} → ${afterSameMinute} registros em email_log`,
  );

  const outboxAfter = outboxFiles();
  const htmlFile = [...outboxAfter]
    .filter((name) => !beforeOutbox.has(name) && name.endsWith(".html"))
    .sort()
    .at(0);

  if (!htmlFile) {
    check("outbox gerado no modo prévia", false, "nenhum HTML novo em server/data/outbox");
  } else {
    const html = readFileSync(join(outboxDir, htmlFile), "utf8");
    check(
      "HTML da prévia sem undefined/NaN",
      !/undefined|\bNaN\b/.test(html),
      `${htmlFile} (${html.length} bytes)`,
    );
  }
} catch (error) {
  failures += 1;
  console.error("Teste do agendador interrompido:", error);
} finally {
  try {
    closeDb();
  } catch {
    // banco já fechado
  }
  for (const suffix of ["", "-wal", "-shm"]) {
    rmSync(`${dbPath}${suffix}`, { force: true });
  }
  for (const name of outboxFiles()) {
    if (!beforeOutbox.has(name)) rmSync(join(outboxDir, name), { force: true });
  }
}

console.log(failures === 0 ? "\nAgendador: todos os testes passaram." : `\n${failures} teste(s) falharam.`);
if (failures > 0) process.exitCode = 1;
