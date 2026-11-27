/**
 * Integridade dos packs de nicho.
 *
 * Garante que cada pack tenha rótulos, vocabulário, pesos somando 100 e preço.
 * Não usa banco. Uso: `npm run qa:niche`.
 */

import assert from "node:assert/strict";
import type { NicheId } from "../../shared/contracts.js";
import {
  DEFAULT_NICHE,
  NICHES,
  nicheFor,
  nicheForSegment,
} from "../../shared/niches.js";

let failures = 0;

function check(name: string, run: () => void): void {
  try {
    run();
    console.log(`PASS  ${name}`);
  } catch (error) {
    failures += 1;
    console.error(`FAIL  ${name} — ${error instanceof Error ? error.message : String(error)}`);
  }
}

const IDS: NicheId[] = ["academia", "escola"];

check("academia é o nicho padrão", () => {
  assert.equal(DEFAULT_NICHE, "academia");
  assert.equal(nicheFor("academia").id, "academia");
  assert.equal(nicheForSegment("academia").segmentLabel, "Academia");
});

check("todo pack tem id, rótulo e descrição", () => {
  for (const id of IDS) {
    const niche = NICHES[id];
    assert.equal(niche.id, id);
    assert.ok(niche.segmentLabel.length > 0, `${id}: segmentLabel vazio`);
    assert.ok(niche.description.length > 20, `${id}: description curta`);
  }
});

check("pesos de cada nicho somam exatamente 100", () => {
  for (const id of IDS) {
    const weights = NICHES[id].defaultWeights;
    const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
    assert.equal(total, 100, `${id}: soma ${total}`);
    assert.ok(NICHES[id].defaultThresholds.high > NICHES[id].defaultThresholds.mid);
    assert.ok(NICHES[id].comboMultiplier >= 1);
  }
});

check("benchmark e preço são positivos", () => {
  for (const id of IDS) {
    const niche = NICHES[id];
    assert.ok(niche.benchmarkChurnPct > 0, `${id}: benchmark`);
    assert.ok(niche.pricing.essentialCents > 0, `${id}: essencial`);
    assert.ok(niche.pricing.networkPerUnitCents > 0, `${id}: rede`);
  }
});

check("vocabulário não tem campo vazio", () => {
  const required = [
    "student",
    "studentPlural",
    "class",
    "classPlural",
    "instructor",
    "instructorPlural",
    "plan",
    "attendance",
    "attendancePlural",
    "assessment",
    "practice",
    "practicePlural",
    "unit",
    "unitPlural",
  ] as const;

  for (const id of IDS) {
    for (const key of required) {
      const value = NICHES[id].vocabulary[key];
      assert.ok(value.length > 0, `${id}.vocabulary.${key} vazio`);
    }
  }
});

check("academia e escola não compartilham vocabulário crítico", () => {
  assert.notEqual(
    NICHES.academia.vocabulary.assessment,
    NICHES.escola.vocabulary.assessment,
  );
  assert.notEqual(
    NICHES.academia.vocabulary.instructor,
    NICHES.escola.vocabulary.instructor,
  );
  assert.notEqual(NICHES.academia.vocabulary.practice, NICHES.escola.vocabulary.practice);
});

check("nicheFor cai no padrão para id desconhecido", () => {
  const fallback = nicheFor("inexistente" as NicheId);
  assert.equal(fallback.id, DEFAULT_NICHE);
});

console.log(
  failures === 0 ? "\nNichos: todos os testes passaram." : `\n${failures} teste(s) falharam.`,
);
if (failures > 0) process.exitCode = 1;
