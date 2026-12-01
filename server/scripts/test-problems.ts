/**
 * Teste determinístico do motor de problemas.
 *
 * Usa um banco temporário (FAROL_DB_PATH), roda o seed completo e verifica os
 * contratos dos domínios, a deduplicação e o estado persistido.
 *
 * Uso: npx tsx server/scripts/test-problems.ts
 */

import { rmSync } from "node:fs";
import { join } from "node:path";

const dbPath = join(
  process.env.TEMP ?? process.cwd(),
  `farol-problems-${Date.now()}-${Math.random().toString(16).slice(2)}.db`,
);

process.env.FAROL_DB_PATH = dbPath;
process.env.SCHEDULER = "off";

const { closeDb, migrate } = await import("../src/db/client.js");
const { runSeed } = await import("../src/db/seed.js");
const { getProblemCenter, updateProblemState } = await import(
  "../src/services/problems.js"
);

const ACAD = "acad-movimento";
const ESCOLA = "idiomas-horizonte";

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

  const center = getProblemCenter(ACAD, 90);
  const domains = new Set(center.problems.map((problem) => problem.domain));

  check(
    "academia retorna retenção",
    domains.has("retention"),
    `${center.problems.filter((problem) => problem.domain === "retention").length} problemas`,
  );
  check(
    "academia retorna ocupação",
    domains.has("occupancy"),
    `${center.problems.filter((problem) => problem.domain === "occupancy").length} problemas`,
  );
  check(
    "academia retorna treino",
    domains.has("training"),
    `${center.problems.filter((problem) => problem.domain === "training").length} problemas`,
  );
  check(
    "academia retorna equipamentos",
    domains.has("equipment"),
    `${center.problems.filter((problem) => problem.domain === "equipment").length} problemas`,
  );
  check(
    "academia retorna contratos",
    domains.has("contracts"),
    `${center.problems.filter((problem) => problem.domain === "contracts").length} problemas`,
  );
  check(
    "academia retorna recebíveis",
    domains.has("receivables"),
    `${center.problems.filter((problem) => problem.domain === "receivables").length} problemas`,
  );

  const retention = center.problems.filter((problem) => problem.domain === "retention");
  const retentionByStudent = new Map<string, number>();
  for (const problem of retention) {
    const key = problem.subject.id;
    retentionByStudent.set(key, (retentionByStudent.get(key) ?? 0) + 1);
  }
  const duplicated = [...retentionByStudent.entries()].filter(([, count]) => count > 1);
  check(
    "um problema de retenção por aluno",
    duplicated.length === 0,
    duplicated.length === 0
      ? `${retention.length} alunos, sem duplicidade`
      : duplicated.map(([id, count]) => `${id}:${count}`).join(", "),
  );

  const subjectDomain = new Map<string, number>();
  for (const problem of center.problems) {
    const key = `${problem.domain}|${problem.subject.kind}|${problem.subject.id}`;
    subjectDomain.set(key, (subjectDomain.get(key) ?? 0) + 1);
  }
  const dedupeFailures = [...subjectDomain.entries()].filter(([, count]) => count > 1);
  check(
    "deduplicação por sujeito + domínio",
    dedupeFailures.length === 0,
    dedupeFailures.length === 0
      ? `${subjectDomain.size} sujeitos únicos`
      : dedupeFailures.map(([key, count]) => `${key}:${count}`).join(", "),
  );

  const malformed = center.problems.filter((problem) => {
    const breakdownOk = problem.impactCents === 0 || problem.impactBreakdown.length > 0;
    return (
      !problem.domain ||
      !problem.code ||
      !breakdownOk ||
      problem.actions.length === 0 ||
      problem.evidence.length === 0
    );
  });
  check(
    "todo problema tem domínio, código, impacto, evidência e ação",
    malformed.length === 0,
    malformed.length === 0
      ? `${center.problems.length} problemas válidos`
      : malformed.map((problem) => problem.id).join(", "),
  );

  const school = getProblemCenter(ESCOLA, 90);
  const schoolDomains = new Set(school.problems.map((problem) => problem.domain));
  check(
    "escola Essencial não retorna equipamentos/contratos",
    !schoolDomains.has("equipment") && !schoolDomains.has("contracts"),
    [...schoolDomains].join(", ") || "nenhum domínio",
  );
  const schoolEquipmentModule = school.modules.find((module) => module.id === "equipment");
  check(
    "módulo de equipamentos bloqueado na escola",
    schoolEquipmentModule !== undefined && schoolEquipmentModule.enabled === false,
    schoolEquipmentModule?.lockedReason ?? "módulo ausente",
  );

  const equipmentCenter = getProblemCenter(ACAD, 90, { domain: "equipment" });
  check(
    "filtro de domínio devolve só equipamentos",
    equipmentCenter.problems.length > 0 &&
      equipmentCenter.problems.every((problem) => problem.domain === "equipment"),
    `${equipmentCenter.problems.length} problemas de equipamento`,
  );

  const target = equipmentCenter.problems[0];
  if (!target) {
    check("estado resolve", false, "nenhum problema de equipamento para testar");
  } else {
    const resolved = updateProblemState(ACAD, target.id, {
      status: "resolved",
      owner: "Teste QA",
    });
    const afterResolve = getProblemCenter(ACAD, 90, { domain: "equipment" }).problems.find(
      (problem) => problem.id === target.id,
    );
    check(
      "state resolve é persistido e some da fila",
      resolved?.status === "resolved" &&
        resolved.owner === "Teste QA" &&
        afterResolve === undefined,
      afterResolve ? "problema ainda visível" : "resolvido saiu da fila",
    );

    const dismissTarget = equipmentCenter.problems[1] ?? target;
    const dismissed = updateProblemState(ACAD, dismissTarget.id, {
      status: "dismissed",
    });
    const afterDismiss = getProblemCenter(ACAD, 90, { domain: "equipment" }).problems.find(
      (problem) => problem.id === dismissTarget.id,
    );
    check(
      "state dismiss é persistido e some da fila",
      dismissed?.status === "dismissed" && afterDismiss === undefined,
      afterDismiss ? "problema ainda visível" : "descartado saiu da fila",
    );
  }

  check(
    "id inválido não grava estado",
    updateProblemState(ACAD, "id-invalido", { status: "resolved" }) === null,
    "retorno nulo para id fora do padrão",
  );
  check(
    "id calculável inexistente retorna nulo",
    updateProblemState(ACAD, "prb_unknown_xyz", { status: "resolved" }) === null,
    "retorno nulo para problema que não existe na varredura",
  );

  check(
    "resposta traz módulos e resumo por domínio",
    center.modules.length > 0 &&
      center.summary.byDomain.length > 0 &&
      center.summary.byDomain.every((item) => item.count > 0),
    `${center.modules.filter((module) => module.enabled).length} módulos ativos · ${
      center.summary.byDomain.length
    } domínios no resumo`,
  );
} catch (error) {
  failures += 1;
  console.error("Teste do motor de problemas interrompido:", error);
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
    ? "\nMotor de problemas: todos os testes passaram."
    : `\n${failures} teste(s) falharam.`,
);
if (failures > 0) process.exitCode = 1;
