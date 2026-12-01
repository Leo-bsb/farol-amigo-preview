/**
 * Teste determinístico do financeiro (recebíveis + contratos).
 *
 * Usa um banco temporário (FAROL_DB_PATH), roda o seed completo e verifica a
 * visão somente leitura, o CRUD de contratos e o registro de acordo.
 *
 * Uso: npx tsx server/scripts/test-finance.ts
 */

import { rmSync } from "node:fs";
import { join } from "node:path";

const dbPath = join(
  process.env.TEMP ?? process.cwd(),
  `farol-finance-${Date.now()}-${Math.random().toString(16).slice(2)}.db`,
);

process.env.FAROL_DB_PATH = dbPath;
process.env.SCHEDULER = "off";

const { closeDb, migrate } = await import("../src/db/client.js");
const { runSeed } = await import("../src/db/seed.js");
const { addDays, todayISO } = await import("../src/lib/format.js");
const {
  createContract,
  createRenegotiation,
  deleteContract,
  getFinanceOverview,
  listContracts,
  updateContract,
} = await import("../src/services/finance.js");

const ACAD = "acad-movimento";

let failures = 0;

function check(name: string, condition: boolean, detail: string): void {
  if (condition) {
    console.log(`PASS  ${name} — ${detail}`);
    return;
  }
  failures += 1;
  console.log(`FAIL  ${name} — ${detail}`);
}

try {
  migrate();
  runSeed({ announce: false });

  const today = todayISO();
  const overview = getFinanceOverview(ACAD);
  check(
    "visão tem recebíveis e contratos",
    overview.receivables.length > 0 && overview.contracts.length > 0,
    `${overview.receivables.length} recebíveis · ${overview.contracts.length} contratos`,
  );
  check(
    "recebíveis vêm ordenados por atraso",
    overview.receivables.every(
      (item, index) =>
        index === 0 ||
        overview.receivables[index - 1]!.daysOverdue >= item.daysOverdue,
    ),
    overview.receivables
      .slice(0, 3)
      .map((item) => `${item.studentName}: ${item.daysOverdue}d`)
      .join(" · "),
  );
  check(
    "resumo bate com os recebíveis",
    overview.summary.overdueCents ===
      overview.receivables
        .filter((item) => item.status === "late")
        .reduce((sum, item) => sum + item.amountCents, 0) &&
      overview.summary.overdueStudents ===
        overview.receivables.filter((item) => item.status === "late").length &&
      overview.summary.cardFailed ===
        overview.receivables.filter((item) => item.cardStatus === "failed").length,
    `${overview.summary.overdueStudents} alunos em atraso · ${overview.summary.cardFailed} cartões recusados`,
  );

  const overdueOnly = getFinanceOverview(ACAD, { status: "overdue" });
  check(
    "filtro overdue devolve só atrasos",
    overdueOnly.receivables.length > 0 &&
      overdueOnly.receivables.every((item) => item.status === "late"),
    `${overdueOnly.receivables.length} atrasos`,
  );

  const created = createContract(ACAD, {
    supplier: "Fornecedor QA",
    category: "Teste automatizado",
    monthlyValueCents: 10_000,
    startsAt: today,
    endsAt: addDays(today, 200),
    autoRenew: true,
    noticeDays: 30,
    nextAdjustmentAt: addDays(today, 90),
    adjustmentIndex: "IPCA",
  });
  check(
    "contrato novo é criado ativo",
    created.id.startsWith("ctr_") &&
      created.status === "active" &&
      created.monthlyValueCents === 10_000 &&
      created.autoRenew === true,
    `${created.id} · ${created.supplier}`,
  );

  check(
    "contrato aparece na lista",
    listContracts(ACAD).some((contract) => contract.id === created.id),
    `${listContracts(ACAD).length} contratos`,
  );

  const updated = updateContract(ACAD, created.id, {
    monthlyValueCents: 12_500,
    autoRenew: false,
    status: "expiring",
  });
  check(
    "contrato é atualizado",
    updated.monthlyValueCents === 12_500 &&
      updated.autoRenew === false &&
      updated.status === "expiring" &&
      updated.supplier === "Fornecedor QA",
    `${updated.monthlyValueCents} centavos · ${updated.status}`,
  );

  const deleted = deleteContract(ACAD, created.id);
  const cancelled = listContracts(ACAD).find((contract) => contract.id === created.id);
  check(
    "contrato é cancelado (soft delete)",
    deleted.ok === true && cancelled?.status === "cancelled",
    cancelled ? `status ${cancelled.status}` : "contrato sumiu da lista",
  );

  const studentId = overview.receivables[0]?.studentId;
  if (!studentId) {
    check("acordo é registrado", false, "nenhum aluno com recebível no seed");
  } else {
    const deal = createRenegotiation(ACAD, {
      studentId,
      originalAmountCents: 30_000,
      agreedAmountCents: 24_000,
      installments: 4,
      firstDueDate: addDays(today, 5),
    });
    check(
      "acordo é registrado sem cobrança",
      deal.id.startsWith("ren_") &&
        deal.status === "active" &&
        deal.studentId === studentId &&
        deal.installments === 4 &&
        deal.agreedAmountCents === 24_000,
      `${deal.id} · ${deal.installments}x de ${deal.agreedAmountCents / 100}`,
    );
  }

  const after = getFinanceOverview(ACAD);
  const activeContracts = after.contracts.filter(
    (contract) => contract.status === "active" || contract.status === "expiring",
  );
  check(
    "resumo de contratos é coerente",
    after.summary.contractsMonthlyCents ===
      activeContracts.reduce((sum, contract) => sum + contract.monthlyValueCents, 0) &&
      after.summary.contractsRenewing ===
        after.contracts.filter(
          (contract) =>
            contract.status !== "cancelled" &&
            contract.autoRenew &&
            contract.endsAt !== null &&
            contract.endsAt <= addDays(today, 30),
        ).length &&
      after.summary.contractsAdjusting ===
        after.contracts.filter(
          (contract) =>
            contract.status !== "cancelled" &&
            contract.nextAdjustmentAt !== null &&
            contract.nextAdjustmentAt <= addDays(today, 30),
        ).length,
    `${activeContracts.length} ativos · ${after.summary.contractsRenewing} renovando · ${after.summary.contractsAdjusting} reajustando`,
  );
  check(
    "due soon e atraso não se sobrepõem",
    after.receivables.every(
      (item) =>
        (item.status === "late" && item.daysOverdue > 0) ||
        (item.status === "open" && item.daysOverdue === 0),
    ),
    `${after.receivables.filter((item) => item.status === "open").length} a vencer`,
  );
} catch (error) {
  failures += 1;
  console.error("Teste financeiro interrompido:", error);
} finally {
  try {
    closeDb();
  } catch {
    // banco já fechado
  }
  for (const suffix of ["", "-wal", "-shm"]) {
    rmSync(`${dbPath}${suffix}`, { force: true });
  }
}

console.log(
  failures === 0
    ? "\nFinanceiro: todos os testes passaram."
    : `\n${failures} teste(s) falharam.`,
);
if (failures > 0) process.exitCode = 1;
