/**
 * Prova funcional na interface — Farol Amigo (QA / Nina).
 *
 * Executa os fluxos críticos com browser real (Edge do sistema):
 *   roteiro, ação rápida "Retornou", ficha com abas, filtros de alunos
 *   e salvamento de pesos (válido e inválido).
 *
 * Requer o servidor no ar (`npm start`), de preferência com o build atual.
 * Salva evidências em `server/data/qa/flow-*.png`, restaura o seed ao final
 * e sai com código 1 se algum passo falhar.
 */

import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const outDir = resolve(root, "server/data/qa");
const base = (process.env.UI_BASE_URL ?? "http://localhost:3333").replace(/\/+$/, "");

const results = [];
let browser;
let page;
const consoleErrors = [];

async function api(path, options = {}) {
  const headers = { Accept: "application/json" };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(`${base}/api${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const text = await response.text();
  const body = text ? JSON.parse(text) : null;
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status} — ${text.slice(0, 160)}`);
  return body;
}

async function login(orgId) {
  return api("/auth/demo", { method: "POST", body: { orgId } });
}

async function step(name, run) {
  try {
    const detail = await run();
    results.push({ name, ok: true, detail });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    results.push({ name, ok: false, detail: message });
    if (page && !page.isClosed()) {
      await page
        .screenshot({ path: resolve(outDir, `flow-falha-${results.length}.png`), animations: "disabled" })
        .catch(() => {});
    }
  }
}

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

async function shot(name) {
  const file = resolve(outDir, `${name}.png`);
  await page.screenshot({ path: file, animations: "disabled" });
  return file;
}

async function run() {
  await mkdir(outDir, { recursive: true });

  const session = await login("acad-movimento");
  const queue = await api("/risk/queue?band=high&limit=8", { token: session.token });
  const target =
    queue.items.find((item) => item.lastAction?.outcome !== "returned") ?? queue.items[0];
  expect(target, "fila high vazia: impossível executar a prova funcional");

  browser = await chromium.launch({ channel: "msedge", headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    deviceScaleFactor: 1,
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
  });
  await context.addInitScript((data) => {
    window.localStorage.setItem("farol.session.v1", JSON.stringify(data));
  }, session);

  page = await context.newPage();
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(`console: ${message.text()}`);
  });
  page.on("pageerror", (error) => consoleErrors.push(`pageerror: ${error.message}`));

  await page.goto(`${base}/app`, { waitUntil: "networkidle", timeout: 60_000 });
  await page.waitForSelector("h2:has-text('Ligar hoje')", { timeout: 25_000 });
  const row = page.locator(`#queue-${target.id}`);
  await row.waitFor({ state: "visible", timeout: 15_000 });

  await step("Fila: abrir roteiro", async () => {
    await row.getByRole("button", { name: /Ver roteiro/ }).click();
    await row.getByText("Roteiro de ligação").waitFor({ timeout: 10_000 });
    const text = await row.innerText();
    expect(text.includes(target.script.slice(0, 24)), "texto do roteiro não apareceu");
    const file = await shot("flow-roteiro");
    return `roteiro expandido · ${file}`;
  });

  await step("Fila: registrar Retornou", async () => {
    const responsePromise = page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/actions") && response.request().method() === "POST",
      { timeout: 20_000 },
    );
    await row.getByTitle("Registrar: aluno vai voltar").click();
    const response = await responsePromise;
    expect(response.ok(), `POST /actions: HTTP ${response.status()}`);
    const payload = await response.json();
    expect(payload.action?.outcome === "returned", "ação gravada sem outcome returned");
    expect(
      payload.student?.lastAction?.outcome === "returned",
      "linha atualizada sem lastAction returned",
    );
    await page
      .getByText("Retorno registrado. Aluno recuperado.")
      .waitFor({ timeout: 10_000 });
    const file = await shot("flow-toast-retorno");
    return `toast + lastAction returned · ${file}`;
  });

  await step("Ficha: abrir e trocar de aba", async () => {
    await row.locator("button").first().click();
    const dialog = page.locator('[role="dialog"][aria-label^="Detalhe de"]');
    await dialog.waitFor({ state: "visible", timeout: 15_000 });

    await dialog.getByRole("tab", { name: /Abordagem/ }).click();
    await dialog.getByText("Objeções prováveis").waitFor({ timeout: 10_000 });
    await dialog.getByText("Mensagem pronta para WhatsApp").waitFor({ timeout: 10_000 });

    await dialog.getByRole("tab", { name: /Histórico/ }).click();
    await dialog.locator("ol li").first().waitFor({ timeout: 10_000 });

    await dialog.getByRole("tab", { name: /Financeiro/ }).click();
    await dialog.getByText("Vencimento").waitFor({ timeout: 10_000 });

    await dialog.getByRole("tab", { name: /Ações/ }).click();
    await dialog.getByText(/Ligação|WhatsApp|E-mail|Visita/).first().waitFor({ timeout: 10_000 });
    const selected = await dialog.locator('[role="tab"][aria-selected="true"]').innerText();
    expect(
      selected.toUpperCase().includes("AÇÕES"),
      `aba ativa inesperada: ${selected}`,
    );
    const file = await shot("flow-ficha-acoes");

    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden", timeout: 10_000 });
    return `Resumo → Abordagem → Histórico → Financeiro → Ações · ${file}`;
  });

  await step("Alunos: filtrar Alto e buscar nome", async () => {
    await page.goto(`${base}/app/alunos`, { waitUntil: "networkidle", timeout: 60_000 });
    await page.waitForSelector('h1:has-text("Alunos")', { timeout: 25_000 });
    await page.waitForSelector("tbody tr", { timeout: 20_000 });

    const filterResponse = page.waitForResponse(
      (response) =>
        response.url().includes("/api/students") && response.url().includes("band=high"),
      { timeout: 20_000 },
    );
    await page.getByRole("button", { name: "Alto", exact: true }).click();
    await filterResponse;
    await page.waitForTimeout(500);

    const filteredBody = await page.locator("tbody").innerText();
    expect(!filteredBody.includes("Médio"), "filtro Alto trouxe risco Médio");
    expect(!filteredBody.includes("Baixo"), "filtro Alto trouxe risco Baixo");

    const search = page.getByLabel("Buscar alunos por nome, e-mail ou telefone");
    const searchResponsePromise = page.waitForResponse(
      (response) =>
        response.url().includes("/api/students") && response.url().includes("search="),
      { timeout: 20_000 },
    );
    await search.fill(target.name);
    const searchResponse = await searchResponsePromise;
    expect(searchResponse.ok(), `GET /students?search: HTTP ${searchResponse.status()}`);
    const searchPayload = await searchResponse.json();
    expect(
      searchPayload.total >= 1 && searchPayload.total < 46,
      `busca "${target.name}": total ${searchPayload.total} (esperado filtrar a lista)`,
    );
    await page.waitForFunction(
      (count) => {
        const rows = document.querySelectorAll("tbody tr").length;
        return rows > 0 && rows <= count;
      },
      searchPayload.total,
      { timeout: 15_000 },
    );
    const searchedBody = await page.locator("tbody").innerText();
    expect(searchedBody.includes(target.name), `busca não encontrou ${target.name}`);
    expect(
      !searchedBody.includes("Janaína"),
      "busca não reduziu a lista: outros alunos continuam visíveis",
    );
    const file = await shot("flow-alunos-filtro");
    return `Alto + busca "${target.name}" · ${file}`;
  });

  await step("Abordagem: registrar envio de WhatsApp", async () => {
    await page.goto(`${base}/app/abordagem`, { waitUntil: "networkidle", timeout: 60_000 });
    await page.waitForSelector('h1:has-text("Abordagem da semana")', { timeout: 25_000 });
    const register = page.getByRole("button", { name: "Registrar envio" }).first();
    await register.waitFor({ state: "visible", timeout: 20_000 });

    const responsePromise = page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/actions") && response.request().method() === "POST",
      { timeout: 20_000 },
    );
    await register.click();
    const response = await responsePromise;
    expect(response.ok(), `POST /actions whatsapp: HTTP ${response.status()}`);
    const payload = await response.json();
    expect(payload.action?.kind === "whatsapp", `kind: ${payload.action?.kind}`);
    await page.getByText("Contato por WhatsApp registrado.").waitFor({ timeout: 10_000 });
    const file = await shot("flow-abordagem-whatsapp");
    return `ação ${payload.action.id} · ${file}`;
  });

  await step("Abordagem: alternar Follow-up", async () => {
    await page.getByRole("button", { name: "Follow-up", exact: true }).click();
    await page
      .getByText(/contato\(s\) feito\(s\) há 2\+ dias|Nenhum follow-up vencido/)
      .waitFor({ timeout: 10_000 });
    const file = await shot("flow-abordagem-followup");
    return `fila de retomada · ${file}`;
  });

  await step("Antecipação: abrir problemas e alternar horizonte", async () => {
    await page.getByRole("link", { name: "Antecipação" }).click();
    await page.getByRole("heading", { name: "Antecipação" }).waitFor({ timeout: 25_000 });
    await page.getByRole("heading", { name: "Problemas no radar" }).waitFor({ timeout: 15_000 });
    const equipmentChip = page
      .locator("button[aria-pressed]")
      .filter({ hasText: "Equipamentos" })
      .first();
    await equipmentChip.click();
    await page
      .getByText(/Preventiva|Equipamento|parado|vida útil/i)
      .first()
      .waitFor({ timeout: 10_000 });
    await page
      .locator("button[aria-pressed]")
      .filter({ hasText: "Todos" })
      .first()
      .click();
    await page.getByRole("button", { name: "30 dias" }).click();
    await page.waitForTimeout(600);
    const body = (await page.locator("body").innerText()).toLowerCase();
    expect(body.includes("valor em jogo"), "painel sem valor em jogo");
    expect(body.includes("evid"), "cards sem evidências");
    const file = await shot("flow-problemas");
    return `antecipação 30 dias · ${file}`;
  });

  await step("Recuperação: alternar motivo/canal e ver ROI", async () => {
    await page.goto(`${base}/app/recuperacao`, { waitUntil: "networkidle", timeout: 60_000 });
    await page.waitForSelector('h1:has-text("Recuperação")', { timeout: 25_000 });
    await page
      .getByText(/Cada R\$ 1 do plano|retorno já apareceu|Ainda sem retorno/)
      .waitFor({ timeout: 10_000 });
    await page.getByRole("button", { name: "Canal", exact: true }).click();
    await page.getByText("WhatsApp", { exact: true }).first().waitFor({ timeout: 10_000 });
    const table = await page.locator("table").innerText();
    expect(table.includes("WhatsApp"), "tabela por canal sem linha de WhatsApp");
    const file = await shot("flow-recuperacao-canal");
    return `ROI + conversão por canal · ${file}`;
  });

  await step("Treino: abrir visão e modal de avaliação", async () => {
    await page.goto(`${base}/app/treino`, { waitUntil: "networkidle", timeout: 60_000 });
    await page.waitForSelector('h1:has-text("Treino e reavaliação")', { timeout: 25_000 });
    await page.getByText(/alunos com plano|Com plano/i).first().waitFor({ timeout: 10_000 });
    await page.getByTitle("Registrar avaliação").first().click();
    await page.getByRole("dialog").waitFor({ timeout: 10_000 });
    await page.getByRole("button", { name: "Cancelar", exact: true }).last().click();
    const file = await shot("flow-treino");
    return `treino + modal de avaliação · ${file}`;
  });

  await step("Financeiro: abrir abas e modal de contrato", async () => {
    await page.goto(`${base}/app/financeiro`, { waitUntil: "networkidle", timeout: 60_000 });
    await page.waitForSelector('h1:has-text("Financeiro")', { timeout: 25_000 });
    await page.getByRole("button", { name: /Contratos/ }).first().click();
    await page.getByText("A receber").first().waitFor({ timeout: 10_000 });
    await page.getByRole("button", { name: "Novo contrato" }).first().click();
    await page.getByRole("dialog").waitFor({ timeout: 10_000 });
    await page.getByRole("button", { name: "Cancelar", exact: true }).last().click();
    const file = await shot("flow-financeiro");
    return `financeiro + modal de contrato · ${file}`;
  });

  await step("Ajustes: bloquear soma 99", async () => {
    await page.goto(`${base}/app/ajustes`, { waitUntil: "networkidle", timeout: 60_000 });
    await page.waitForSelector("#weight-recency", { timeout: 25_000 });
    const input = page.locator("#weight-recency");
    const original = Number(await input.inputValue());
    expect(Number.isFinite(original) && original > 0, `peso original inesperado: ${original}`);

    await input.fill(String(original - 1));
    await page.getByText("A soma está em 99 de 100.").waitFor({ timeout: 10_000 });
    const save = page.getByRole("button", { name: "Salvar e recalcular" });
    expect(await save.isDisabled(), "botão de salvar deveria estar desabilitado com soma 99");
    const file = await shot("flow-ajustes-99");

    await input.fill(String(original));
    await page.waitForTimeout(300);
    expect(!(await save.isDisabled()), "botão de salvar não reabilitou com soma 100");
    return `soma 99 bloqueada · ${file}`;
  });

  await step("Ajustes: salvar pesos com soma 100", async () => {
    const save = page.getByRole("button", { name: "Salvar e recalcular" });
    const responsePromise = page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/settings/weights") &&
        response.request().method() === "PUT",
      { timeout: 30_000 },
    );
    await save.click();
    const response = await responsePromise;
    expect(response.ok(), `PUT /settings/weights: HTTP ${response.status()}`);
    const payload = await response.json();
    expect(payload.weightsTotal === 100, `weightsTotal: ${payload.weightsTotal}`);
    await page
      .getByText("Pesos salvos. Os scores da base foram recalculados.")
      .waitFor({ timeout: 10_000 });
    const file = await shot("flow-ajustes-salvo");
    return `soma 100 salva e recalculada · ${file}`;
  });

  await step("E-mail: status Ativo e prévia com HTML real", async () => {
    await page.goto(`${base}/app/ajustes`, { waitUntil: "networkidle", timeout: 60_000 });
    await page.waitForSelector("#weight-recency", { timeout: 25_000 });

    const emailSection = page.locator("section", {
      has: page.getByRole("heading", { name: "E-mail de segunda", exact: true }),
    });
    await emailSection.waitFor({ state: "visible", timeout: 20_000 });
    await emailSection.scrollIntoViewIfNeeded();
    await page
      .waitForFunction(
        () => document.querySelectorAll(".skeleton").length === 0,
        undefined,
        { timeout: 15_000 },
      )
      .catch(() => {});

    const activeStatus = await emailSection.getByText("Ativo", { exact: true }).count();
    expect(activeStatus >= 1, "status do e-mail deveria ser Ativo");
    const toggle = emailSection.getByRole("switch", {
      name: /Ativar ou desativar o e-mail de segunda/,
    });
    expect((await toggle.getAttribute("aria-checked")) === "true", "switch deveria iniciar ativo");

    const previewResponsePromise = page.waitForResponse(
      (response) => response.url().endsWith("/api/emails/preview"),
      { timeout: 25_000 },
    );
    await emailSection.getByRole("button", { name: /Ver prévia/ }).click();
    const previewResponse = await previewResponsePromise;
    expect(previewResponse.ok(), `GET /emails/preview: HTTP ${previewResponse.status()}`);
    const previewPayload = await previewResponse.json();
    expect(previewPayload.itemCount === 5, `preview.itemCount: ${previewPayload.itemCount}`);
    expect(previewPayload.html.length > 6_000, `preview.html: ${previewPayload.html.length} B`);

    const dialog = page.locator('[role="dialog"][aria-labelledby="email-preview-title"]');
    await dialog.waitFor({ state: "visible", timeout: 15_000 });
    const iframe = dialog.locator('iframe[title="Prévia do e-mail de segunda"]');
    await iframe.waitFor({ state: "visible", timeout: 20_000 });
    const frame = iframe.contentFrame();
    await frame.locator("body").waitFor({ timeout: 15_000 });
    const emailText = await frame.locator("body").innerText();
    expect(emailText.toUpperCase().includes("VALOR EM JOGO"), "iframe sem faixa de valor em jogo");
    expect(emailText.includes("Abrir a fila completa"), "iframe sem CTA da fila");
    expect(/undefined|\bNaN\b/.test(emailText) === false, "iframe contém undefined/NaN");

    const file = await shot("flow-email-preview");
    await dialog.getByRole("button", { name: "Fechar prévia do e-mail" }).click();
    await dialog.waitFor({ state: "hidden", timeout: 10_000 });
    return `Ativo · iframe com ${previewPayload.html.length} B de HTML · ${file}`;
  });

  await step("E-mail: desativar, salvar, reativar e persistir", async () => {
    const emailSection = page.locator("section", {
      has: page.getByRole("heading", { name: "E-mail de segunda", exact: true }),
    });
    const toggle = emailSection.getByRole("switch", {
      name: /Ativar ou desativar o e-mail de segunda/,
    });

    const offResponsePromise = page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/emails/settings") &&
        response.request().method() === "PUT",
      { timeout: 25_000 },
    );
    await toggle.click();
    expect((await toggle.getAttribute("aria-checked")) === "false", "switch não desativou");
    await emailSection.getByRole("button", { name: "Salvar", exact: true }).click();
    const offResponse = await offResponsePromise;
    expect(offResponse.ok(), `PUT /emails/settings (off): HTTP ${offResponse.status()}`);
    const offPayload = await offResponse.json();
    expect(offPayload.settings.enabled === false, "enabled deveria ser false após salvar");
    await emailSection.getByText("Desativado", { exact: true }).first().waitFor({ timeout: 10_000 });
    await page
      .getByText("Agenda do e-mail de segunda salva.")
      .first()
      .waitFor({ timeout: 10_000 });
    expect(
      (await emailSection.getByText("Ativo", { exact: true }).count()) === 0,
      "status ainda mostra Ativo depois de desativar",
    );

    const onResponsePromise = page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/emails/settings") &&
        response.request().method() === "PUT",
      { timeout: 25_000 },
    );
    await toggle.click();
    await emailSection.getByRole("button", { name: "Salvar", exact: true }).click();
    const onResponse = await onResponsePromise;
    expect(onResponse.ok(), `PUT /emails/settings (on): HTTP ${onResponse.status()}`);
    const onPayload = await onResponse.json();
    expect(onPayload.settings.enabled === true, "enabled deveria ser true após reativar");
    await emailSection.getByText("Ativo", { exact: true }).first().waitFor({ timeout: 10_000 });

    const file = await shot("flow-email-preferencias");
    return `desativado → salvo → reativado → salvo · ${file}`;
  });

  await step("E-mail: enviar agora em modo prévia e histórico", async () => {
    const emailSection = page.locator("section", {
      has: page.getByRole("heading", { name: "E-mail de segunda", exact: true }),
    });
    const logBefore = await api("/emails/log?limit=100", { token: session.token });

    await emailSection.getByRole("button", { name: /Ver prévia/ }).click();
    const dialog = page.locator('[role="dialog"][aria-labelledby="email-preview-title"]');
    await dialog.waitFor({ state: "visible", timeout: 20_000 });
    await dialog.getByRole("button", { name: "Enviar agora" }).click();
    await dialog.getByText(/Enviar para \d+/).waitFor({ timeout: 10_000 });

    const sendResponsePromise = page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/emails/send") &&
        response.request().method() === "POST",
      { timeout: 30_000 },
    );
    await dialog.getByRole("button", { name: "Confirmar envio" }).click();
    const sendResponse = await sendResponsePromise;
    expect(sendResponse.ok(), `POST /emails/send: HTTP ${sendResponse.status()}`);
    const payload = await sendResponse.json();
    expect(payload.preview === true, `send.preview: ${payload.preview}`);
    expect(payload.log.status === "preview", `send.log.status: ${payload.log.status}`);
    expect(payload.outboxFile !== null, "outboxFile nulo no modo prévia");
    expect(existsSync(payload.outboxFile), `outbox não existe: ${payload.outboxFile}`);

    await dialog.waitFor({ state: "hidden", timeout: 15_000 });
    await page
      .getByText(/Modo prévia: e-mail gravado em server\/data\/outbox\//)
      .first()
      .waitFor({ timeout: 15_000 });

    const logAfter = await api("/emails/log?limit=100", { token: session.token });
    expect(logAfter.length === logBefore.length + 1, `log: ${logBefore.length} → ${logAfter.length}`);
    expect(logAfter[0].status === "preview", `emailLog[0].status: ${logAfter[0].status}`);
    expect(logAfter[0].subject.includes("em jogo"), `emailLog[0].subject: ${logAfter[0].subject}`);
    await emailSection.getByText("Prévia", { exact: true }).first().waitFor({ timeout: 15_000 });
    await emailSection
      .getByText(/alunos para ligar hoje/)
      .first()
      .waitFor({ timeout: 15_000 });

    const file = await shot("flow-email-historico");
    return `${payload.log.id} · ${payload.outboxFile.split(/[\\/]/).pop()} · histórico atualizado · ${file}`;
  });

  await step("E-mail: preferências persistem após recarregar", async () => {
    await page.reload({ waitUntil: "networkidle", timeout: 60_000 });
    await page.waitForSelector("#weight-recency", { timeout: 25_000 });
    const emailSection = page.locator("section", {
      has: page.getByRole("heading", { name: "E-mail de segunda", exact: true }),
    });
    await emailSection.waitFor({ state: "visible", timeout: 20_000 });
    await page
      .waitForFunction(
        () => document.querySelectorAll(".skeleton").length === 0,
        undefined,
        { timeout: 15_000 },
      )
      .catch(() => {});

    const toggle = emailSection.getByRole("switch", {
      name: /Ativar ou desativar o e-mail de segunda/,
    });
    expect((await toggle.getAttribute("aria-checked")) === "true", "preferência não persistiu após reload");
    expect(
      (await emailSection.getByText("Ativo", { exact: true }).count()) >= 1,
      "status não mostra Ativo após reload",
    );
    expect(
      (await emailSection.locator("#email-weekday").inputValue()) === "1",
      "weekday não persistiu como segunda",
    );
    expect(
      (await emailSection.locator("#email-hour").inputValue()) === "7",
      "hora não persistiu como 07:00",
    );
    await emailSection.getByText("Prévia", { exact: true }).first().waitFor({ timeout: 10_000 });
    const file = await shot("flow-email-persistencia");
    return `Ativo · segunda 07:00 · histórico de prévia presente · ${file}`;
  });

  await step("Ajustes: importar CSV pela interface", async () => {
    const csvPath = resolve(root, "docs/exemplos/alunos-exemplo.csv");
    await page.setInputFiles("#csv-file", csvPath);
    await page.getByText("Pronto para importar").waitFor({ timeout: 20_000 });

    const commitPromise = page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/import/commit") && response.request().method() === "POST",
      { timeout: 60_000 },
    );
    await page.getByRole("button", { name: /Importar 8 linhas/ }).click();
    const response = await commitPromise;
    expect(response.ok(), `POST /import/commit: HTTP ${response.status()}`);
    const payload = await response.json();
    expect(payload.rows === 8, `commit.rows: ${payload.rows}`);
    expect(
      payload.inserted + payload.updated + payload.skipped === 8,
      "commit: contadores não fecham em 8",
    );
    await page.getByText(/inseridos · .* atualizados · .* ignorados/).waitFor({ timeout: 20_000 });
    const file = await shot("flow-import-csv");
    return `${payload.inserted} inseridos · ${payload.updated} atualizados · ${payload.skipped} ignorados · ${file}`;
  });

  await step("Console sem erro", async () => {
    expect(consoleErrors.length === 0, consoleErrors.join(" | "));
    return "nenhum error/pageerror";
  });

  await context.close();
}

async function cleanup() {
  try {
    const session = await login("acad-movimento");
    await api("/admin/reseed", { token: session.token, method: "POST" });
    return true;
  } catch (error) {
    console.error("Falha ao restaurar o seed:", error);
    return false;
  }
}

run()
  .catch((error) => {
    console.error("Prova funcional interrompida:", error);
    results.push({ name: "Execução", ok: false, detail: String(error) });
  })
  .then(async () => {
    if (browser) await browser.close().catch(() => {});
    const reseeded = await cleanup();

    const width = Math.max(28, ...results.map((result) => result.name.length));
    const failed = results.filter((result) => !result.ok);
    console.log("");
    console.log(`${"PASSO".padEnd(width)}  RESULTADO  DETALHE`);
    console.log(`${"-".repeat(width)}  ---------  ${"-".repeat(52)}`);
    for (const result of results) {
      console.log(
        `${result.name.padEnd(width)}  ${(result.ok ? "PASS" : "FAIL").padEnd(9)}  ${result.detail}`,
      );
    }
    console.log("");
    console.log(
      `${results.length - failed.length}/${results.length} PASS · ${failed.length} FAIL · seed ${
        reseeded ? "restaurado" : "NÃO restaurado"
      }`,
    );
    if (failed.length > 0 || !reseeded) process.exitCode = 1;
  });
