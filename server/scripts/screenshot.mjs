/**
 * QA visual — captura as telas do Farol Amigo com o Edge do sistema.
 *
 * Uso:
 *   npm run qa:ui                 # servidor de produção em http://localhost:3333
 *   UI_BASE_URL=http://localhost:3333 npm run qa:ui
 *
 * Requer o servidor já no ar (`npm start`). Não baixa navegador: usa `msedge`.
 * Salva os PNGs em `server/data/qa/` e sai com código 1 se alguma tela falhar.
 */

import { mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const outDir = resolve(root, "server/data/qa");
const base = (process.env.UI_BASE_URL ?? "http://localhost:3333").replace(/\/+$/, "");

const results = [];

async function login(orgId) {
  const response = await fetch(`${base}/api/auth/demo`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ orgId }),
  });
  if (!response.ok) {
    throw new Error(`auth/demo ${orgId}: HTTP ${response.status}`);
  }
  return response.json();
}

async function firstStudent(session, band) {
  const response = await fetch(`${base}/api/students?band=${band}&pageSize=1`, {
    headers: { Authorization: `Bearer ${session.token}`, Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(`students ${band}: HTTP ${response.status}`);
  }
  const payload = await response.json();
  const student = payload.items?.[0];
  if (!student) throw new Error(`students ${band}: nenhum aluno no seed`);
  return student;
}

function attachDiagnostics(page, bucket) {
  page.on("console", (message) => {
    if (message.type() === "error") bucket.push(`console: ${message.text()}`);
  });
  page.on("pageerror", (error) => bucket.push(`pageerror: ${error.message}`));
}

async function capture(page, options) {
  const {
    name,
    path: route,
    selector,
    fullPage = false,
    waitNoSkeleton = false,
    bucket,
    fatal = true,
  } = options;

  bucket.length = 0;
  const file = resolve(outDir, `${name}.png`);
  const problems = [];

  await page.goto(`${base}${route}`, { waitUntil: "networkidle", timeout: 60_000 });
  if (selector) {
    await page.waitForSelector(selector, { timeout: 25_000 });
  }

  if (waitNoSkeleton) {
    try {
      await page.waitForFunction(
        () => document.querySelectorAll(".skeleton").length === 0,
        undefined,
        { timeout: 15_000 },
      );
    } catch {
      problems.push("skeleton ainda visível após 15s");
    }
  }

  await page.waitForTimeout(350);

  const bodyText = await page.locator("body").innerText();
  if (/Não foi possível/i.test(bodyText)) problems.push("texto de erro: Não foi possível");
  if (/Tentar de novo/i.test(bodyText)) problems.push("texto de erro: Tentar de novo");
  if (/\bNaN\b/.test(bodyText)) problems.push("texto com NaN");
  if (/\bundefined\b/.test(bodyText)) problems.push("texto com undefined");

  const layout = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    skeletons: document.querySelectorAll(".skeleton").length,
  }));
  if (layout.scrollWidth > layout.innerWidth + 1) {
    problems.push(
      `overflow horizontal: ${layout.scrollWidth}px de conteúdo em ${layout.innerWidth}px`,
    );
  }
  if (layout.skeletons > 0) problems.push(`${layout.skeletons} skeleton(s) visível(is)`);

  if (bucket.length > 0) {
    problems.push(...bucket);
  }

  await page.screenshot({ path: file, fullPage, animations: "disabled" });

  const ok = problems.length === 0;
  results.push({ name, route, file, ok, problems: [...problems], fatal });
  return ok;
}

async function run() {
  await mkdir(outDir, { recursive: true });

  const acadSession = await login("acad-movimento");
  const idiomaSession = await login("idiomas-horizonte");
  const acadStudent = await firstStudent(acadSession, "high");

  let browser;
  try {
    browser = await chromium.launch({ channel: "msedge", headless: true });

    /* Landing e entrada — estado público */
    const publicContext = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
      deviceScaleFactor: 1,
      locale: "pt-BR",
      timezoneId: "America/Sao_Paulo",
    });
    const publicPage = await publicContext.newPage();
    const publicBucket = [];
    attachDiagnostics(publicPage, publicBucket);

    await capture(publicPage, {
      name: "landing",
      path: "/",
      selector: 'h1:has-text("Toda segunda")',
      fullPage: true,
      bucket: publicBucket,
    });

    await capture(publicPage, {
      name: "entrar",
      path: "/entrar",
      selector: 'h1:has-text("Entre na demonstração")',
      waitNoSkeleton: true,
      bucket: publicBucket,
    });

    await publicContext.close();

    /* Aplicação — Academia Movimento */
    const appContext = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
      deviceScaleFactor: 1,
      locale: "pt-BR",
      timezoneId: "America/Sao_Paulo",
    });
    await appContext.addInitScript((session) => {
      window.localStorage.setItem("farol.session.v1", JSON.stringify(session));
    }, acadSession);
    const appPage = await appContext.newPage();
    const appBucket = [];
    attachDiagnostics(appPage, appBucket);

    const appScreens = [
      {
        name: "app-hoje",
        path: "/app",
        selector: "h2:has-text('Ligar hoje')",
      },
      {
        name: "app-aluno",
        path: `/app?aluno=${encodeURIComponent(acadStudent.id)}`,
        selector: '[role="dialog"][aria-label^="Detalhe de"]',
      },
      {
        name: "app-alunos",
        path: "/app/alunos",
        selector: 'h1:has-text("Alunos")',
      },
      {
        name: "app-abordagem",
        path: "/app/abordagem",
        selector: 'h1:has-text("Abordagem da semana")',
      },
      {
        name: "app-problemas",
        path: "/app/problemas",
        selector: 'h1:has-text("Antecipação")',
      },
      {
        name: "app-mapa",
        path: "/app/mapa",
        selector: 'h1:has-text("Mapa de evasão")',
      },
      {
        name: "app-recuperacao",
        path: "/app/recuperacao",
        selector: 'h1:has-text("Recuperação")',
      },
      {
        name: "app-treino",
        path: "/app/treino",
        selector: 'h1:has-text("Treino e reavaliação")',
      },
      {
        name: "app-financeiro",
        path: "/app/financeiro",
        selector: 'h1:has-text("Financeiro")',
      },
      {
        name: "app-ajustes",
        path: "/app/ajustes",
        selector: 'h1:has-text("Ajustes")',
      },
    ];

    for (const screen of appScreens) {
      await capture(appPage, {
        ...screen,
        waitNoSkeleton: true,
        bucket: appBucket,
      });
    }

    await appContext.close();

    /* Mobile — 390 × 844 */
    const mobileContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 1,
      isMobile: true,
      hasTouch: true,
      locale: "pt-BR",
      timezoneId: "America/Sao_Paulo",
    });
    await mobileContext.addInitScript((session) => {
      window.localStorage.setItem("farol.session.v1", JSON.stringify(session));
    }, acadSession);
    const mobilePage = await mobileContext.newPage();
    const mobileBucket = [];
    attachDiagnostics(mobilePage, mobileBucket);
    await capture(mobilePage, {
      name: "app-mobile",
      path: "/app",
      selector: "h2:has-text('Ligar hoje')",
      waitNoSkeleton: true,
      bucket: mobileBucket,
    });
    await capture(mobilePage, {
      name: "app-abordagem-mobile",
      path: "/app/abordagem",
      selector: 'h1:has-text("Abordagem da semana")',
      waitNoSkeleton: true,
      bucket: mobileBucket,
    });

    // Ficha mobile na aba Abordagem: confere o rodapé com WhatsApp, Ligar e Registrar.
    mobileBucket.length = 0;
    await mobilePage.goto(`${base}/app?aluno=${encodeURIComponent(acadStudent.id)}`, {
      waitUntil: "networkidle",
      timeout: 60_000,
    });
    const mobileDialog = mobilePage.locator('[role="dialog"][aria-label^="Detalhe de"]');
    await mobileDialog.waitFor({ state: "visible", timeout: 20_000 });
    await mobileDialog.getByRole("tab", { name: /Abordagem/ }).click();
    await mobileDialog.getByText("Mensagem pronta para WhatsApp").waitFor({ timeout: 10_000 });
    const drawerLayout = await mobilePage.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    const drawerProblems = [];
    if (drawerLayout.scrollWidth > drawerLayout.innerWidth + 1) {
      drawerProblems.push(
        `overflow horizontal: ${drawerLayout.scrollWidth}px de conteúdo em ${drawerLayout.innerWidth}px`,
      );
    }
    drawerProblems.push(...mobileBucket);
    const drawerFile = resolve(outDir, "app-aluno-abordagem-mobile.png");
    await mobilePage.screenshot({ path: drawerFile, animations: "disabled" });
    results.push({
      name: "app-aluno-abordagem-mobile",
      route: `/app?aluno=${acadStudent.id}`,
      file: drawerFile,
      ok: drawerProblems.length === 0,
      problems: drawerProblems,
      fatal: true,
    });
    await mobileContext.close();

    /* Idiomas Horizonte */
    const idiomaContext = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
      deviceScaleFactor: 1,
      locale: "pt-BR",
      timezoneId: "America/Sao_Paulo",
    });
    await idiomaContext.addInitScript((session) => {
      window.localStorage.setItem("farol.session.v1", JSON.stringify(session));
    }, idiomaSession);
    const idiomaPage = await idiomaContext.newPage();
    const idiomaBucket = [];
    attachDiagnostics(idiomaPage, idiomaBucket);
    await capture(idiomaPage, {
      name: "idiomas-app",
      path: "/app",
      selector: "h2:has-text('Ligar hoje')",
      waitNoSkeleton: true,
      bucket: idiomaBucket,
    });
    await idiomaContext.close();
  } finally {
    if (browser) await browser.close();
  }

  /* Relatório */
  const nameWidth = Math.max(16, ...results.map((result) => result.name.length));
  const failed = results.filter((result) => !result.ok);
  console.log("");
  console.log(`${"TELA".padEnd(nameWidth)}  RESULTADO  CAMINHO`);
  console.log(`${"-".repeat(nameWidth)}  ---------  ${"-".repeat(48)}`);
  for (const result of results) {
    console.log(
      `${result.name.padEnd(nameWidth)}  ${(result.ok ? "PASS" : "FAIL").padEnd(9)}  ${result.file}`,
    );
    for (const problem of result.problems) {
      console.log(`${"".padEnd(nameWidth)}             ↳ ${problem}`);
    }
  }
  console.log("");
  console.log(`${results.length - failed.length}/${results.length} telas OK · ${failed.length} com problema`);

  if (failed.length > 0) process.exitCode = 1;
}

run().catch((error) => {
  console.error("QA visual interrompido:", error);
  process.exitCode = 1;
});
