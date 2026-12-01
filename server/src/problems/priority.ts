import type { ProblemCandidate } from "./types.js";
import {
  CONFIDENCE_FACTOR,
  CONFIDENCE_RANK,
  dedupeKey,
} from "./types.js";

export function priorityScore(candidate: ProblemCandidate): number {
  const urgency = Math.max(1, candidate.windowDays);
  return (candidate.impactCents * CONFIDENCE_FACTOR[candidate.confidence]) / urgency;
}

function compareCandidates(a: ProblemCandidate, b: ProblemCandidate): number {
  return (
    priorityScore(b) - priorityScore(a) ||
    CONFIDENCE_RANK[b.confidence] - CONFIDENCE_RANK[a.confidence] ||
    b.impactCents - a.impactCents ||
    a.windowDays - b.windowDays ||
    a.title.localeCompare(b.title)
  );
}

function mergeGroup(group: ProblemCandidate[]): ProblemCandidate {
  const sorted = [...group].sort(compareCandidates);
  const base = sorted[0] ?? group[0];
  if (!base) throw new Error("Grupo de deduplicação vazio");

  const strongestConfidence = sorted.reduce(
    (best, item) =>
      CONFIDENCE_RANK[item.confidence] > CONFIDENCE_RANK[best] ? item.confidence : best,
    base.confidence,
  );

  const evidence = new Map<string, ProblemCandidate["evidence"][number]>();
  for (const item of sorted) {
    for (const entry of item.evidence) {
      evidence.set(`${entry.code}|${entry.detail}`, entry);
    }
  }

  const actions = new Map<string, ProblemCandidate["actions"][number]>();
  for (const item of sorted) {
    for (const action of item.actions) {
      actions.set(`${action.kind}|${action.title}`, action);
    }
  }

  const signals = [...new Set(sorted.flatMap((item) => item.signals))];

  return {
    ...base,
    confidence: strongestConfidence,
    windowDays: Math.min(...sorted.map((item) => item.windowDays)),
    evidence: [...evidence.values()],
    actions: [...actions.values()].slice(0, 6),
    signals,
  };
}

/**
 * Um problema por sujeito + domínio. Quando dois detectores do mesmo domínio
 * apontam o mesmo sujeito, o maior impacto vira a base e os demais entram como
 * evidência/sinal — o impacto não é somado duas vezes.
 */
export function dedupeCandidates(candidates: ProblemCandidate[]): ProblemCandidate[] {
  const groups = new Map<string, ProblemCandidate[]>();
  for (const candidate of candidates) {
    const key = dedupeKey(candidate);
    const list = groups.get(key) ?? [];
    list.push(candidate);
    groups.set(key, list);
  }
  return [...groups.values()].map(mergeGroup);
}

/**
 * Impacto × confiança / urgência, com diversificação por domínio.
 * Reserva uma vaga para cada domínio antes de preencher o restante.
 */
export function prioritizeCandidates(
  candidates: ProblemCandidate[],
  horizonDays: number,
  limit = 24,
): ProblemCandidate[] {
  const deduped = dedupeCandidates(
    candidates.filter((candidate) => candidate.windowDays <= horizonDays),
  );
  const sorted = [...deduped].sort(compareCandidates);
  const byDomain = new Map<string, ProblemCandidate[]>();
  for (const candidate of sorted) {
    const list = byDomain.get(candidate.domain) ?? [];
    list.push(candidate);
    byDomain.set(candidate.domain, list);
  }

  const domainOrder = [...byDomain.entries()]
    .sort((a, b) => compareCandidates(a[1][0] as ProblemCandidate, b[1][0] as ProblemCandidate))
    .map(([domain]) => domain);

  const picked: ProblemCandidate[] = [];
  const seen = new Set<string>();

  const pick = (candidate: ProblemCandidate): boolean => {
    if (picked.length >= limit) return false;
    const key = dedupeKey(candidate);
    if (seen.has(key)) return false;
    picked.push(candidate);
    seen.add(key);
    return true;
  };

  /* Uma vaga por domínio representado. */
  for (const domain of domainOrder) {
    const first = byDomain.get(domain)?.[0];
    if (first) pick(first);
  }

  /*
   * Preenche por prioridade com teto por domínio: retenção continua sendo o
   * núcleo da lista, mas ocupação/equipamentos/contratos não desaparecem
   * atrás dela. Cada domínio já tem uma vaga garantida acima.
   */
  const counts = new Map<string, number>(domainOrder.map((domain) => [domain, 1]));
  const retentionCap = Math.max(8, Math.ceil(limit * 0.55));
  const otherCap = Math.max(3, Math.ceil(limit / 8));
  for (const candidate of sorted) {
    if (picked.length >= limit) break;
    const count = counts.get(candidate.domain) ?? 0;
    const cap = candidate.domain === "retention" ? retentionCap : otherCap;
    if (count >= cap) continue;
    if (pick(candidate)) counts.set(candidate.domain, count + 1);
  }

  /* Se ainda sobrou espaço (poucos domínios), completa por prioridade pura. */
  for (const candidate of sorted) {
    if (picked.length >= limit) break;
    pick(candidate);
  }

  return picked.sort(compareCandidates);
}
