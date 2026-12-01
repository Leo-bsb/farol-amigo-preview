/**
 * QA da prévia estática (Cloudflare Pages).
 *
 * Pré-requisito: build estático servido em STATIC_BASE_URL (padrão :4173).
 *   npm run build:pages
 *   npx vite preview --config web/vite.config.ts --port 4173
 *   npm run qa:static
 */
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const here = dirname(fileURLToPath(import.meta.url));
const qaDir = resolve(here, "../data/qa");
const base = (process.env.STATIC_BASE_URL ?? "http://localhost:4173").replace(/\/+$/, "");

const browser = await chromium.launch({ channel: "msedge" });
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  locale: "pt-BR",
  timezoneId: "America/Sao_Paulo",
});
const page = await context.newPage();
const errors = [];

page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
page.on("console", (message) => {
  if (message.type() === "error") errors.push(`console: ${message.text()}`);
});

const results = [];

async function step(name, run) {
  try {
    await run();
    results.push({ name, ok: true, detail: "ok" });
  } catch (error) {
    results.push({ name, ok: false, detail: error instanceof Error ? error.message : String(error) });
  }
}

async function screenshot(name) {
  mkdirSync(qaDir, { recursive: true });
  const file = resolve(qaDir, `${name}.png`);
  await page.screenshot({ path: file, fullPage: false, animations: "disabled" });
  return file;
}

await step("entrar na prévia", async () => {
  await page.goto(`${base}/#/entrar`, { waitUntil: "networkidle", timeout: 60_000 });
  await page.getByText("Academia Movimento").first().click();
  await page.waitForSelector('h2:has-text("Ligar hoje")', { timeout: 30_000 });
});

await step("treino", async () => {
  await page.goto(`${base}/#/app/treino`, { waitUntil: "networkidle", timeout: 60_000 });
  await page.waitForSelector('h1:has-text("Treino e reavaliação")', { timeout: 30_000 });
  await page.getByText(/alunos com plano|Com plano/i).first().waitFor({ timeout: 15_000 });
  await screenshot("static-treino");
});

await step("financeiro", async () => {
  await page.goto(`${base}/#/app/financeiro`, { waitUntil: "networkidle", timeout: 60_000 });
  await page.waitForSelector('h1:has-text("Financeiro")', { timeout: 30_000 });
  await page.getByText(/Em atraso/i).first().waitFor({ timeout: 15_000 });
  await page.getByRole("button", { name: /Contratos/ }).first().click();
  await page.getByRole("button", { name: "Novo contrato" }).first().waitFor({ timeout: 15_000 });
  await screenshot("static-financeiro");
});

await step("cobrança mock em ajustes", async () => {
  await page.goto(`${base}/#/app/ajustes`, { waitUntil: "networkidle", timeout: 60_000 });
  await page.waitForSelector('h1:has-text("Ajustes")', { timeout: 30_000 });
  await page.getByText("Plano e cobrança").first().waitFor({ timeout: 15_000 });
  await page.getByText(/modo mock|mock/i).first().waitFor({ timeout: 15_000 });
  await screenshot("static-billing");
});

for (const result of results) {
  console.log(`${result.ok ? "PASS" : "FAIL"}  ${result.name} — ${result.detail}`);
}
if (errors.length > 0) {
  console.log("\nErros de console:");
  for (const error of errors) console.log(`- ${error}`);
}
await browser.close();

if (results.some((result) => !result.ok) || errors.length > 0) {
  process.exitCode = 1;
}
