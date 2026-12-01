import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type {
  EmailLogEntry,
  EmailProvider,
  EmailSettings,
  EmailStatus,
  OrgSummary,
  ProblemCenterResponse,
  QueueItem,
  SendEmailResponse,
  UpdateEmailSettingsRequest,
} from "../../../shared/contracts.js";
import { DATA_DIR, getDb } from "../db/client.js";
import { ORGS } from "../db/seed-config.js";
import { MODULES } from "../../../shared/modules.js";
import { formatBRL, nowISO, weekdayLabel, diffDays, todayISO } from "../lib/format.js";
import { unprocessable } from "../lib/http.js";
import { localParts, zonedTimeToUtc } from "../lib/timezone.js";
import { getDashboard } from "./analytics.js";
import { getProblemCenter } from "./problems.js";
import { listFollowUpItems } from "./students.js";

/* ------------------------------------------------------------------ */
/* Configuração / provider                                             */
/* ------------------------------------------------------------------ */

const DEFAULT_FROM = "Farol Amigo <farol@farolamigo.com.br>";
const DEFAULT_APP_URL = "http://localhost:3333";
const OUTBOX_DIR = join(DATA_DIR, "outbox");
const DEFAULT_RECIPIENTS = ["gestao@farolamigo.com.br"];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function resendKey(): string | null {
  const key = process.env.RESEND_API_KEY?.trim();
  return key ? key : null;
}

function emailProvider(): EmailProvider {
  return resendKey() ? "resend" : "preview";
}

function fromAddress(): string {
  return process.env.EMAIL_FROM?.trim() || DEFAULT_FROM;
}

function appUrl(): string {
  return (process.env.APP_URL?.trim() || DEFAULT_APP_URL).replace(/\/+$/, "");
}

/* ------------------------------------------------------------------ */
/* Persistência de preferências                                        */
/* ------------------------------------------------------------------ */

interface EmailSettingsRow {
  org_id: string;
  enabled: number;
  recipients_json: string;
  weekday: number;
  hour: number;
  timezone: string;
  last_sent_at: string | null;
  updated_at: string;
}

function selectSettingsRow(orgId: string): EmailSettingsRow | undefined {
  return getDb()
    .prepare("SELECT * FROM email_settings WHERE org_id = ?")
    .get(orgId) as unknown as EmailSettingsRow | undefined;
}

function defaultRecipientsFor(orgId: string): string[] {
  const org = ORGS.find((item) => item.id === orgId);
  return org ? [...org.emailRecipients] : [...DEFAULT_RECIPIENTS];
}

/**
 * Seed cria as preferências, mas a leitura também funciona em banco antigo:
 * se a linha não existir, cria os padrões da demo em vez de quebrar a rota.
 */
function readSettingsRow(orgId: string): EmailSettingsRow {
  const existing = selectSettingsRow(orgId);
  if (existing) return existing;

  const org = getDb()
    .prepare("SELECT id FROM organizations WHERE id = ?")
    .get(orgId) as unknown as { id: string } | undefined;
  if (!org) throw new Error(`Organização ${orgId} não encontrada`);

  getDb()
    .prepare(
      `INSERT INTO email_settings
         (org_id, enabled, recipients_json, weekday, hour, timezone, last_sent_at, updated_at)
       VALUES (?, 1, ?, 1, 7, 'America/Sao_Paulo', NULL, ?)`,
    )
    .run(orgId, JSON.stringify(defaultRecipientsFor(orgId)), nowISO());

  const created = selectSettingsRow(orgId);
  if (!created) throw new Error(`Não foi possível criar as preferências de e-mail de ${orgId}`);
  return created;
}

function parseRecipients(json: string): string[] {
  try {
    const parsed = JSON.parse(json) as unknown;
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

/** 1–10 e-mails válidos; duplicados (case-insensitive) são removidos. */
export function normalizeRecipients(input: string[]): string[] {
  const seen = new Set<string>();
  const recipients: string[] = [];

  for (const raw of input) {
    const value = raw.trim();
    if (!value) throw unprocessable("Há um destinatário vazio na lista");
    if (!EMAIL_RE.test(value)) throw unprocessable(`Destinatário inválido: ${value}`);
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    recipients.push(value);
  }

  if (recipients.length === 0) throw unprocessable("Informe ao menos um destinatário de e-mail");
  if (recipients.length > 10) throw unprocessable("O e-mail de segunda aceita no máximo 10 destinatários");
  return recipients;
}

export function getEmailSettings(orgId: string, now: Date = new Date()): EmailSettings {
  const row = readSettingsRow(orgId);
  const settings: EmailSettings = {
    enabled: row.enabled === 1,
    recipients: parseRecipients(row.recipients_json),
    weekday: Number(row.weekday),
    hour: Number(row.hour),
    timezone: row.timezone,
    lastSentAt: row.last_sent_at,
    nextSendAt: null,
    provider: emailProvider(),
    fromAddress: fromAddress(),
  };
  settings.nextSendAt = computeNextSendAt(settings, now);
  return settings;
}

export function updateEmailSettings(
  orgId: string,
  patch: UpdateEmailSettingsRequest,
  now: Date = new Date(),
): EmailSettings {
  const current = getEmailSettings(orgId, now);
  const recipients =
    patch.recipients === undefined ? current.recipients : normalizeRecipients(patch.recipients);
  const weekday = patch.weekday ?? current.weekday;
  const hour = patch.hour ?? current.hour;

  if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) {
    throw unprocessable("O dia da semana deve estar entre 0 (domingo) e 6 (sábado)");
  }
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
    throw unprocessable("A hora do envio deve estar entre 0 e 23");
  }

  const enabled = patch.enabled ?? current.enabled;

  getDb()
    .prepare(
      `UPDATE email_settings
          SET enabled = ?, recipients_json = ?, weekday = ?, hour = ?, updated_at = ?
        WHERE org_id = ?`,
    )
    .run(enabled ? 1 : 0, JSON.stringify(recipients), weekday, hour, nowISO(), orgId);

  return getEmailSettings(orgId, now);
}

/* ------------------------------------------------------------------ */
/* Próximo envio                                                       */
/* ------------------------------------------------------------------ */

/**
 * Próxima ocorrência de `weekday`/`hour` no fuso configurado (ISO UTC).
 * Percorre os próximos 7 dias de calendário local e converte a hora de parede
 * para UTC — sem biblioteca de datas.
 */
export function computeNextSendAt(
  settings: Pick<EmailSettings, "weekday" | "hour" | "timezone">,
  now: Date = new Date(),
): string {
  const local = localParts(now, settings.timezone);

  for (let offset = 0; offset <= 7; offset += 1) {
    const day = new Date(Date.UTC(local.year, local.month - 1, local.day + offset));
    if (day.getUTCDay() !== settings.weekday) continue;

    const candidate = zonedTimeToUtc(
      day.getUTCFullYear(),
      day.getUTCMonth() + 1,
      day.getUTCDate(),
      settings.hour,
      0,
      settings.timezone,
    );

    if (candidate.getTime() > now.getTime()) return candidate.toISOString();
  }

  throw new Error("Não foi possível calcular o próximo envio do e-mail semanal");
}

/* ------------------------------------------------------------------ */
/* Digest                                                              */
/* ------------------------------------------------------------------ */

export interface WeeklyDigest {
  subject: string;
  html: string;
  text: string;
  itemCount: number;
  valueAtRiskCents: number;
  recipients: string[];
}

function brl(cents: number): string {
  return formatBRL(cents).replace(/\u00A0/g, " ");
}

function plural(count: number, singular: string, pluralForm: string): string {
  return count === 1 ? singular : pluralForm;
}

function buildSubject(itemCount: number, valueAtRiskCents: number): string {
  return `${itemCount} ${plural(itemCount, "aluno", "alunos")} para ligar hoje · ${brl(valueAtRiskCents)} em jogo`;
}

function greetingFor(itemCount: number): string {
  if (itemCount === 0) return "Bom dia. A fila de hoje está em dia.";
  return `Bom dia. Separei ${itemCount} ${plural(itemCount, "ligação", "ligações")} para hoje.`;
}

function daysSentence(item: QueueItem): string {
  if (item.daysSinceLastVisit === null) return "sem presença registrada desde a matrícula";
  if (item.daysSinceLastVisit === 0) return "apareceu hoje";
  return `há ${item.daysSinceLastVisit} ${plural(item.daysSinceLastVisit, "dia", "dias")} sem aparecer`;
}

function daysSinceContact(item: QueueItem): number | null {
  const createdAt = item.lastAction?.createdAt;
  if (!createdAt) return null;
  return Math.max(0, diffDays(createdAt.slice(0, 10), todayISO()));
}

function contactAge(item: QueueItem): string {
  const days = daysSinceContact(item);
  if (days === null) return "contato sem data";
  if (days === 0) return "contato hoje";
  return `contato há ${days} ${plural(days, "dia", "dias")}`;
}

function planLine(item: QueueItem): string {
  return [item.planName, item.className ?? item.unitName].filter(Boolean).join(" · ");
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function scriptOf(item: QueueItem): string {
  const script = item.script.trim();
  return script || "Puxe conversa pelo motivo acima e confirme o melhor horário desta semana.";
}

/** O detalhe de recência repete os dias sem aparecer; nos demais motivos ele agrega. */
function reasonDetailHtml(item: QueueItem): string {
  if (!item.topReason.detail || item.topReason.code === "recency") return "";
  return ` · ${escapeHtml(item.topReason.detail)}`;
}

function reasonText(item: QueueItem): string {
  if (!item.topReason.detail || item.topReason.code === "recency") return item.topReason.label;
  return `${item.topReason.label} — ${item.topReason.detail}`;
}

function formatDigestDate(now: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("pt-BR", {
    timeZone,
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).formatToParts(now);

  const pick = (type: string): string =>
    parts.find((part) => part.type === type)?.value.replace(/\./g, "").toUpperCase() ?? "";

  return `${pick("weekday")} · ${pick("day")} ${pick("month")} ${pick("year")}`;
}

interface RenderContext {
  org: OrgSummary;
  items: QueueItem[];
  followUps: QueueItem[];
  problemCenter: ProblemCenterResponse;
  totalCents: number;
  dateLabel: string;
  appUrl: string;
  weekdayName: string;
  timeLabel: string;
}

const MONO = "'JetBrains Mono',Consolas,'Courier New',monospace";
const SANS = "Manrope,Arial,sans-serif";
const SERIF = "Georgia,'Times New Roman',serif";

function blockHtml(item: QueueItem, index: number): string {
  const number = String(index + 1).padStart(2, "0");
  const reasonDetail = reasonDetailHtml(item);
  const whatsapp = item.outreach.whatsappUrl;

  return `<tr>
  <td style="padding:22px 32px 0 32px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
      <tr>
        <td width="38" valign="top" style="padding-top:2px;font-family:${MONO};font-size:12px;letter-spacing:1px;color:#8A5A12;">${number}</td>
        <td valign="top" style="font-family:${SANS};">
          <div style="font-size:17px;font-weight:700;line-height:1.3;color:#101B1D;">${escapeHtml(item.name)}</div>
          <div style="padding-top:3px;font-size:13px;line-height:1.45;color:#4C6669;">${escapeHtml(planLine(item))}</div>
          <div style="padding-top:10px;font-size:10px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:#B23A2E;">${escapeHtml(item.topReason.label)}</div>
          <div style="padding-top:4px;font-size:13px;line-height:1.45;color:#4C6669;">${escapeHtml(daysSentence(item))}${reasonDetail}</div>
        </td>
        <td width="128" valign="top" align="right" style="font-family:${SANS};white-space:nowrap;">
          <div style="font-size:10px;letter-spacing:1px;text-transform:uppercase;color:#4C6669;">em risco</div>
          <div style="padding-top:3px;font-size:16px;font-weight:700;color:#101B1D;">${brl(item.valueAtRiskCents)}</div>
        </td>
      </tr>
      <tr>
        <td colspan="3" style="padding-top:12px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#F7F3EA" style="background-color:#F7F3EA;border-left:3px solid #E5A63C;">
            <tr>
              <td style="padding:12px 14px;font-family:${SERIF};font-size:14px;font-style:italic;line-height:1.55;color:#283A3C;">${escapeHtml(scriptOf(item))}</td>
            </tr>
          </table>
        </td>
      </tr>
      <tr>
        <td colspan="3" style="padding-top:8px;font-family:${SANS};font-size:12px;line-height:1.5;color:#4C6669;">
          <strong style="color:#101B1D;">${escapeHtml(item.outreach.strategy)}:</strong> ${escapeHtml(item.outreach.offer)}
        </td>
      </tr>
      ${
        whatsapp
          ? `<tr>
        <td colspan="3" style="padding-top:10px;">
          <a href="${escapeHtml(whatsapp)}" style="display:inline-block;padding:9px 16px;font-family:${SANS};font-size:12.5px;font-weight:700;color:#FFFFFF;background-color:#1F6256;text-decoration:none;border-radius:4px;">Abrir WhatsApp com a mensagem pronta</a>
        </td>
      </tr>`
          : ""
      }
      <tr>
        <td colspan="3" style="padding-top:18px;">
          <div style="border-top:1px solid #E6E1D5;height:1px;line-height:1px;font-size:0;">&nbsp;</div>
        </td>
      </tr>
    </table>
  </td>
</tr>`;
}

function followUpBlockHtml(items: QueueItem[]): string {
  if (items.length === 0) return "";

  const rows = items
    .map(
      (item) => `<li style="margin-top:6px;">
        <strong style="color:#101B1D;">${escapeHtml(item.name)}</strong>
        <span style="color:#4C6669;"> · ${escapeHtml(contactAge(item))}</span><br>
        <span style="color:#4C6669;font-size:12px;">${escapeHtml(item.topReason.label)} · ${escapeHtml(item.outreach.strategy)}</span>
      </li>`,
    )
    .join("");

  return `<tr>
  <td style="padding:24px 32px 0 32px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#F7F3EA" style="background-color:#F7F3EA;border:1px solid #E6E1D5;">
      <tr>
        <td style="padding:14px 16px;font-family:${SANS};">
          <div style="font-family:${MONO};font-size:10px;letter-spacing:1.4px;text-transform:uppercase;color:#8A5A12;">Retomar contato</div>
          <div style="padding-top:5px;font-size:12px;line-height:1.5;color:#4C6669;">Já foram contatados e ainda não voltaram. Comece por eles.</div>
          <ul style="margin:10px 0 0 18px;padding:0;font-size:13px;line-height:1.55;color:#101B1D;">${rows}</ul>
        </td>
      </tr>
    </table>
  </td>
</tr>`;
}

function problemBlockHtml(center: ProblemCenterResponse): string {
  if (center.summary.total === 0) {
    return `<tr>
  <td style="padding:24px 32px 0 32px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#EDF6F3" style="background-color:#EDF6F3;border:1px solid #D7EBE5;">
      <tr>
        <td style="padding:14px 16px;font-family:${SANS};">
          <div style="font-family:${MONO};font-size:10px;letter-spacing:1.4px;text-transform:uppercase;color:#184E45;">Problemas da semana</div>
          <div style="padding-top:5px;font-size:13px;line-height:1.5;color:#101B1D;">Nenhum problema crítico na janela de 7 dias. Continue monitorando.</div>
        </td>
      </tr>
    </table>
  </td>
</tr>`;
  }

  // O e-mail é o ritual de retenção; os outros domínios entram depois dele.
  const ordered = [...center.problems].sort((a, b) => {
    const aRetention = a.domain === "retention" ? 0 : 1;
    const bRetention = b.domain === "retention" ? 0 : 1;
    return aRetention - bRetention || b.impactCents - a.impactCents;
  });
  const rows = ordered
    .slice(0, 5)
    .map((problem) => {
      const domain = MODULES[problem.domain]?.name ?? problem.typeLabel;
      return `<li style="margin-top:7px;">
        <strong style="color:#101B1D;">${escapeHtml(problem.title)}</strong>
        <span style="color:#8A5A12;font-weight:700;"> · ${brl(problem.impactCents)}</span>
        <span style="color:#4C6669;"> · ${escapeHtml(problem.predictedWindow.label)}</span><br>
        <span style="color:#4C6669;font-size:12px;">${escapeHtml(domain)} · ${escapeHtml(problem.typeLabel)}${problem.actions[0] ? ` · ${escapeHtml(problem.actions[0].title)}` : ""}</span>
      </li>`;
    })
    .join("");

  return `<tr>
  <td style="padding:24px 32px 0 32px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#FBEFD5" style="background-color:#FBEFD5;border:1px solid #F4D289;">
      <tr>
        <td style="padding:14px 16px;font-family:${SANS};">
          <div style="font-family:${MONO};font-size:10px;letter-spacing:1.4px;text-transform:uppercase;color:#8A5A12;">Problemas da semana</div>
          <div style="padding-top:5px;font-size:13px;line-height:1.5;color:#101B1D;">
            <strong>${center.summary.total}</strong> ${center.summary.total === 1 ? "problema" : "problemas"} · <strong>${brl(center.summary.impactCents)}</strong> em jogo
          </div>
          <ul style="margin:10px 0 0 18px;padding:0;font-size:13px;line-height:1.55;color:#101B1D;">${rows}</ul>
          <div style="padding-top:9px;font-size:12px;color:#4C6669;">Abra a fila de problemas para ver evidências e ações.</div>
        </td>
      </tr>
    </table>
  </td>
</tr>`;
}

function renderHtml(ctx: RenderContext): string {
  const blocks = ctx.items.map((item, index) => blockHtml(item, index)).join("\n");
  const prefsUrl = escapeHtml(`${ctx.appUrl}/app/ajustes`);
  const queueUrl = escapeHtml(`${ctx.appUrl}/app`);

  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(ctx.org.name)} · ${escapeHtml(buildSubject(ctx.items.length, ctx.totalCents))}</title>
</head>
<body style="margin:0;padding:0;background-color:#E6E1D5;-webkit-text-size-adjust:100%;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#E6E1D5" style="background-color:#E6E1D5;">
    <tr>
      <td align="center" style="padding:28px 12px;">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="#FFFFFF" style="width:600px;max-width:600px;background-color:#FFFFFF;border:1px solid #D8D1C2;">
          <tr>
            <td bgcolor="#101B1D" style="background-color:#101B1D;padding:24px 32px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="font-family:${SANS};font-size:19px;letter-spacing:0.3px;color:#F7F3EA;">Farol <strong style="font-weight:700;color:#E5A63C;">Amigo</strong></td>
                  <td align="right" style="font-family:${MONO};font-size:11px;letter-spacing:1.4px;color:#9DB0AF;">${escapeHtml(ctx.dateLabel)}</td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:30px 32px 18px 32px;">
              <div style="font-family:${SERIF};font-size:26px;font-weight:600;line-height:1.25;color:#101B1D;">${escapeHtml(greetingFor(ctx.items.length))}</div>
              <div style="padding-top:10px;font-family:${SANS};font-size:14px;line-height:1.6;color:#4C6669;">Cada nome vem com o motivo e o roteiro da ligação. Leva menos de quinze minutos.</div>
            </td>
          </tr>
          <tr>
            <td bgcolor="#E5A63C" style="background-color:#E5A63C;padding:16px 32px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="font-family:${MONO};font-size:10px;letter-spacing:1.6px;text-transform:uppercase;color:#3A2A0C;">Valor em jogo nesta lista</td>
                  <td align="right" style="font-family:${SERIF};font-size:24px;font-weight:700;color:#101B1D;white-space:nowrap;">${brl(ctx.totalCents)}</td>
                </tr>
              </table>
            </td>
          </tr>
${blocks}
${followUpBlockHtml(ctx.followUps)}
${problemBlockHtml(ctx.problemCenter)}
          <tr>
            <td align="center" style="padding:26px 32px 8px 32px;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td bgcolor="#1F6256" style="background-color:#1F6256;border-radius:6px;">
                    <a href="${queueUrl}" style="display:inline-block;padding:14px 26px;font-family:${SANS};font-size:15px;font-weight:700;color:#FFFFFF;text-decoration:none;">Abrir a fila completa</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 32px 0 32px;">
              <div style="border-top:1px solid #E6E1D5;height:1px;line-height:1px;font-size:0;">&nbsp;</div>
            </td>
          </tr>
          <tr>
            <td style="padding:16px 32px 30px 32px;font-family:${SANS};font-size:11px;line-height:1.7;color:#4C6669;">
              Você recebe este e-mail porque é gestor de <strong style="color:#101B1D;">${escapeHtml(ctx.org.name)}</strong> e escolheu receber a fila semanal na ${escapeHtml(ctx.weekdayName)} às ${ctx.timeLabel}.<br>
              <a href="${prefsUrl}" style="color:#1F6256;text-decoration:underline;">Gerenciar preferências</a> · ${escapeHtml(ctx.org.city)}
            </td>
          </tr>
        </table>
        <div style="width:600px;max-width:600px;padding-top:14px;font-family:${MONO};font-size:10px;letter-spacing:1.2px;color:#4C6669;text-align:center;">FAROL AMIGO · QUEM LIGAR HOJE</div>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function renderText(ctx: RenderContext): string {
  const lines: string[] = [];
  lines.push("FAROL AMIGO — quem ligar hoje");
  lines.push(ctx.dateLabel);
  lines.push("");
  lines.push(greetingFor(ctx.items.length));
  lines.push("Cada nome vem com o motivo e o roteiro da ligação. Leva menos de quinze minutos.");
  lines.push("");
  lines.push(`VALOR EM JOGO NESTA LISTA: ${brl(ctx.totalCents)}`);
  lines.push("");

  ctx.items.forEach((item, index) => {
    const number = String(index + 1).padStart(2, "0");
    const reason = reasonText(item);

    lines.push(`${number}. ${item.name}`);
    lines.push(`    ${planLine(item)}`);
    lines.push(`    Motivo: ${reason}`);
    lines.push(`    ${daysSentence(item)}`);
    lines.push(`    Em risco: ${brl(item.valueAtRiskCents)}`);
    lines.push(`    Roteiro: ${scriptOf(item)}`);
    lines.push(`    Abordagem: ${item.outreach.strategy} — ${item.outreach.offer}`);
    if (item.outreach.whatsappUrl) lines.push(`    WhatsApp: ${item.outreach.whatsappUrl}`);
    lines.push("");
  });

  if (ctx.followUps.length > 0) {
    lines.push("RETOMAR CONTATO — já foram contatados e ainda não voltaram");
    for (const item of ctx.followUps) {
      lines.push(`- ${item.name} — ${contactAge(item)} · ${item.topReason.label} · ${item.outreach.strategy}`);
      if (item.outreach.whatsappUrl) lines.push(`  WhatsApp: ${item.outreach.whatsappUrl}`);
    }
    lines.push("");
  }

  if (ctx.problemCenter.summary.total > 0) {
    lines.push("PROBLEMAS DA SEMANA");
    lines.push(
      `${ctx.problemCenter.summary.total} problema(s) · ${brl(ctx.problemCenter.summary.impactCents)} em jogo`,
    );
    for (const problem of ctx.problemCenter.problems.slice(0, 4)) {
      lines.push(
        `- ${problem.title} · ${brl(problem.impactCents)} · ${problem.predictedWindow.label}${problem.actions[0] ? ` · ${problem.actions[0].title}` : ""}`,
      );
    }
    lines.push("");
  }

  lines.push(`Abrir a fila completa: ${ctx.appUrl}/app`);
  lines.push(`Problemas e antecipação: ${ctx.appUrl}/app/problemas`);
  lines.push("");
  lines.push(
    `Você recebe este e-mail porque é gestor de ${ctx.org.name} e escolheu receber a fila semanal na ${ctx.weekdayName} às ${ctx.timeLabel}.`,
  );
  lines.push(`Gerenciar preferências: ${ctx.appUrl}/app/ajustes`);
  lines.push(`${ctx.org.city} · Farol Amigo`);
  return lines.join("\n");
}

export function buildWeeklyDigest(orgId: string, now: Date = new Date()): WeeklyDigest {
  const dashboard = getDashboard(orgId);
  const settings = getEmailSettings(orgId, now);
  const items = dashboard.queue.slice(0, 5);
  const mainIds = new Set(items.map((item) => item.id));
  const followUps = listFollowUpItems(orgId, 2, 5).filter((item) => !mainIds.has(item.id)).slice(0, 3);
  const problemCenter = getProblemCenter(orgId, 7);
  const totalCents = items.reduce((sum, item) => sum + item.valueAtRiskCents, 0);

  const context: RenderContext = {
    org: dashboard.org,
    items,
    followUps,
    problemCenter,
    totalCents,
    dateLabel: formatDigestDate(now, settings.timezone),
    appUrl: appUrl(),
    weekdayName: weekdayLabel(settings.weekday, false).toLowerCase(),
    timeLabel: `${String(settings.hour).padStart(2, "0")}:00`,
  };

  return {
    subject: buildSubject(items.length, totalCents),
    html: renderHtml(context),
    text: renderText(context),
    itemCount: items.length,
    valueAtRiskCents: totalCents,
    recipients: settings.recipients,
  };
}

/* ------------------------------------------------------------------ */
/* Envio                                                               */
/* ------------------------------------------------------------------ */

interface LogInput {
  orgId: string;
  sentAt: string;
  status: EmailStatus;
  provider: EmailProvider;
  recipients: string[];
  subject: string;
  itemCount: number;
  error: string | null;
}

function insertEmailLog(input: LogInput): EmailLogEntry {
  const id = `eml_${randomUUID()}`;
  getDb()
    .prepare(
      `INSERT INTO email_log
         (id, org_id, sent_at, status, provider, recipients_json, subject, item_count, error)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      input.orgId,
      input.sentAt,
      input.status,
      input.provider,
      JSON.stringify(input.recipients),
      input.subject,
      input.itemCount,
      input.error,
    );

  return {
    id,
    sentAt: input.sentAt,
    status: input.status,
    provider: input.provider,
    recipients: input.recipients,
    subject: input.subject,
    itemCount: input.itemCount,
    error: input.error,
  };
}

function touchLastSentAt(orgId: string, iso: string): void {
  getDb()
    .prepare("UPDATE email_settings SET last_sent_at = ?, updated_at = ? WHERE org_id = ?")
    .run(iso, iso, orgId);
}

/** Modo demo: grava o e-mail em disco e devolve o caminho do HTML. */
function writePreviewFiles(orgId: string, digest: WeeklyDigest): string {
  mkdirSync(OUTBOX_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const base = `${orgId}-${stamp}`;
  const htmlPath = join(OUTBOX_DIR, `${base}.html`);
  writeFileSync(htmlPath, digest.html, "utf8");
  writeFileSync(join(OUTBOX_DIR, `${base}.txt`), digest.text, "utf8");
  return htmlPath;
}

export interface SendWeeklyDigestOptions {
  dryRun?: boolean;
}

async function sendWithResend(digest: WeeklyDigest): Promise<void> {
  const key = resendKey();
  if (!key) throw new Error("RESEND_API_KEY ausente");

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: fromAddress(),
      to: digest.recipients,
      subject: digest.subject,
      html: digest.html,
      text: digest.text,
    }),
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    const detail = body.slice(0, 280) || response.statusText;
    throw new Error(`Resend ${response.status}: ${detail}`);
  }
}

export async function sendWeeklyDigest(
  orgId: string,
  options: SendWeeklyDigestOptions = {},
): Promise<SendEmailResponse> {
  const digest = buildWeeklyDigest(orgId);
  const provider = emailProvider();
  const sentAt = nowISO();

  if (options.dryRun) {
    return {
      log: {
        id: `dry_${randomUUID()}`,
        sentAt,
        status: "preview",
        provider,
        recipients: digest.recipients,
        subject: digest.subject,
        itemCount: digest.itemCount,
        error: null,
      },
      preview: provider === "preview",
      outboxFile: null,
    };
  }

  let status: EmailStatus;
  let error: string | null = null;
  let outboxFile: string | null = null;

  if (provider === "resend") {
    try {
      await sendWithResend(digest);
      status = "sent";
    } catch (failure) {
      status = "failed";
      error = failure instanceof Error ? failure.message : String(failure);
    }
  } else {
    try {
      outboxFile = writePreviewFiles(orgId, digest);
      status = "preview";
    } catch (failure) {
      status = "failed";
      error = failure instanceof Error ? failure.message : String(failure);
    }
  }

  const log = insertEmailLog({
    orgId,
    sentAt,
    status,
    provider,
    recipients: digest.recipients,
    subject: digest.subject,
    itemCount: digest.itemCount,
    error,
  });

  // Falha de envio não marca o dia como enviado: o agendador pode tentar de novo.
  if (status !== "failed") touchLastSentAt(orgId, sentAt);

  return { log, preview: provider === "preview" && status === "preview", outboxFile };
}

/* ------------------------------------------------------------------ */
/* Histórico                                                           */
/* ------------------------------------------------------------------ */

interface EmailLogRow {
  id: string;
  sent_at: string;
  status: EmailStatus;
  provider: EmailProvider;
  recipients_json: string;
  subject: string;
  item_count: number;
  error: string | null;
}

export function listEmailLog(orgId: string, limit = 20): EmailLogEntry[] {
  const rows = getDb()
    .prepare(
      `SELECT id, sent_at, status, provider, recipients_json, subject, item_count, error
         FROM email_log
        WHERE org_id = ?
        ORDER BY sent_at DESC
        LIMIT ?`,
    )
    .all(orgId, Math.max(1, Math.min(100, Math.floor(limit)))) as unknown as EmailLogRow[];

  return rows.map((row) => ({
    id: row.id,
    sentAt: row.sent_at,
    status: row.status,
    provider: row.provider,
    recipients: parseRecipients(row.recipients_json),
    subject: row.subject,
    itemCount: Number(row.item_count),
    error: row.error,
  }));
}
