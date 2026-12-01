/**
 * Teste determinístico do Pro v2 (treino e reavaliação).
 *
 * Usa um banco temporário (FAROL_DB_PATH), roda o seed completo e verifica a
 * visão operacional, o upsert de plano e o registro manual de avaliação.
 *
 * Uso: npx tsx server/scripts/test-pro-training.ts
 */

import { rmSync } from "node:fs";
import { join } from "node:path";

const dbPath = join(
  process.env.TEMP ?? process.cwd(),
  `farol-training-${Date.now()}-${Math.random().toString(16).slice(2)}.db`,
);

process.env.FAROL_DB_PATH = dbPath;
process.env.SCHEDULER = "off";

const { closeDb, migrate } = await import("../src/db/client.js");
const { runSeed } = await import("../src/db/seed.js");
const { addDays } = await import("../src/lib/format.js");
const { getTrainingOverview, upsertTrainingPlan, createAssessment } = await import(
  "../src/services/training.js"
);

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

  const overview = getTrainingOverview(ACAD);
  check(
    "visão lista os alunos ativos",
    overview.items.length === overview.summary.activeStudents &&
      overview.summary.activeStudents > 0,
    `${overview.summary.activeStudents} alunos ativos`,
  );
  check(
    "há alunos com plano e planos vencidos",
    overview.summary.withPlan > 0 && overview.summary.planStale > 0,
    `${overview.summary.withPlan} com plano · ${overview.summary.planStale} vencidos`,
  );
  check(
    "há avaliação vencida e professor responsável",
    overview.summary.assessmentOverdue > 0 &&
      overview.instructors.length > 0 &&
      overview.items.some((item) => item.instructor !== null),
    `${overview.summary.assessmentOverdue} avaliações vencidas · ${overview.instructors.length} professores`,
  );
  check(
    "há aluno sem plano",
    overview.summary.planMissing > 0,
    `${overview.summary.planMissing} alunos sem plano`,
  );

  const stale = getTrainingOverview(ACAD, { status: "stale" });
  check(
    "filtro stale devolve só planos vencidos",
    stale.items.length > 0 && stale.items.every((item) => item.planStatus === "stale"),
    `${stale.items.length} itens`,
  );

  const firstInstructor = overview.instructors[0];
  if (firstInstructor) {
    const filtered = getTrainingOverview(ACAD, { instructor: firstInstructor.name });
    check(
      "filtro por professor",
      filtered.items.length === firstInstructor.students &&
        filtered.items.every((item) => item.instructor === firstInstructor.name),
      `${firstInstructor.name}: ${filtered.items.length} alunos`,
    );
  } else {
    check("filtro por professor", false, "nenhum professor no seed");
  }

  const missingPlan = overview.items.find((item) => item.planStatus === "missing");
  if (!missingPlan) {
    check("upsert em aluno sem plano", false, "nenhum aluno sem plano no seed");
  } else {
    const updated = upsertTrainingPlan(ACAD, missingPlan.studentId, {
      status: "active",
      prescribedSessionsPerWeek: 3,
      instructor: "QA Treino",
    });
    check(
      "upsert cria plano ativo",
      updated.planStatus === "active" &&
        updated.prescribedSessionsPerWeek === 3 &&
        updated.instructor === "QA Treino",
      `${updated.studentId} · ${updated.planStatus} · ${updated.prescribedSessionsPerWeek}x/semana`,
    );

    const afterMissing = getTrainingOverview(ACAD, { status: "missing" });
    check(
      "upsert limpa o flag plan_missing",
      !afterMissing.items.some((item) => item.studentId === missingPlan.studentId) &&
        !updated.flags.includes("plan_missing"),
      `${afterMissing.items.length} alunos seguem sem plano`,
    );

    const again = upsertTrainingPlan(ACAD, missingPlan.studentId, {
      prescribedSessionsPerWeek: 4,
    });
    check(
      "segundo upsert atualiza o mesmo plano",
      again.planStatus === "active" && again.prescribedSessionsPerWeek === 4,
      `prescrição agora ${again.prescribedSessionsPerWeek}x/semana`,
    );
  }

  const missingAssessment = overview.items.find(
    (item) => item.assessmentStatus === "missing",
  );
  if (!missingAssessment) {
    check(
      "avaliação manual em aluno sem avaliação",
      false,
      "nenhum aluno sem avaliação no seed",
    );
  } else {
    const response = createAssessment(ACAD, {
      studentId: missingAssessment.studentId,
      type: "periodic",
      professional: "QA Avaliação",
    });
    check(
      "avaliação manual é registrada com próxima data",
      response.assessment.id.startsWith("asm_manual_") &&
        response.assessment.nextDueAt === addDays(response.assessment.date, 120),
      `${response.assessment.id} · próxima em ${response.assessment.nextDueAt}`,
    );
    check(
      "avaliação limpa o flag assessment_missing",
      response.training.assessmentStatus !== "missing" &&
        !response.training.flags.includes("assessment_missing"),
      `status agora ${response.training.assessmentStatus}`,
    );

    const afterAssessment = getTrainingOverview(ACAD).items.find(
      (item) => item.studentId === missingAssessment.studentId,
    );
    check(
      "visão reflete a avaliação nova",
      afterAssessment !== undefined &&
        afterAssessment.assessmentStatus !== "missing" &&
        afterAssessment.lastAssessmentAt === response.assessment.date,
      afterAssessment
        ? `última avaliação em ${afterAssessment.lastAssessmentAt}`
        : "aluno não encontrado na visão",
    );
  }

  check(
    "resposta traz data de geração em ISO",
    !Number.isNaN(Date.parse(overview.generatedAt)),
    overview.generatedAt,
  );
} catch (error) {
  failures += 1;
  console.error("Teste de treino interrompido:", error);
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
    ? "\nPro v2 (treino): todos os testes passaram."
    : `\n${failures} teste(s) falharam.`,
);
if (failures > 0) process.exitCode = 1;
