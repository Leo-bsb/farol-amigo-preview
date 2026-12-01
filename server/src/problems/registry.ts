import type { ProblemCandidate, ProblemContext, ProblemDetector } from "./types.js";
import { contractsDetector } from "./detectors/contracts.js";
import { equipmentDetector } from "./detectors/equipment.js";
import { occupancyDetector } from "./detectors/occupancy.js";
import { receivablesDetector } from "./detectors/receivables.js";
import { retentionDetector } from "./detectors/retention.js";
import { teamDetector } from "./detectors/team.js";
import { trainingDetector } from "./detectors/training.js";

/**
 * Ordem importa: retenção roda primeiro e marca os alunos que já têm um
 * problema de retenção. Treino usa essa marca para não duplicar o mesmo risco
 * em dois cards.
 */
const DETECTORS: ProblemDetector[] = [
  retentionDetector,
  occupancyDetector,
  trainingDetector,
  equipmentDetector,
  receivablesDetector,
  contractsDetector,
  teamDetector,
];

export function enabledDetectors(ctx: ProblemContext): ProblemDetector[] {
  return DETECTORS.filter((detector) => ctx.enabledModules.has(detector.domain));
}

export function runDetectors(ctx: ProblemContext): ProblemCandidate[] {
  const candidates: ProblemCandidate[] = [];

  for (const detector of enabledDetectors(ctx)) {
    const found = detector.detect(ctx);
    candidates.push(...found);

    if (detector.domain === "retention") {
      for (const candidate of found) {
        if (candidate.studentId) ctx.claimedStudentIds.add(candidate.studentId);
      }
    }
  }

  return candidates;
}

export { DETECTORS };
