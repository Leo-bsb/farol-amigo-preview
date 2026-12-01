import { createHash } from "node:crypto";
import type {
  ModuleSummary,
  OrgSummary,
  Problem,
  ProblemCenterResponse,
  ProblemDomain,
  ProblemDomainSummary,
  ProblemSummary,
  ProblemType,
  UpdateProblemStateRequest,
} from "../../../shared/contracts.js";
import { getDb } from "../db/client.js";
import { addDays, formatBRL, nowISO } from "../lib/format.js";
import { moduleSummaries } from "../../../shared/modules.js";
import { getOrgSummary } from "./analytics.js";
import { loadProblemContext } from "../problems/context.js";
import { prioritizeCandidates } from "../problems/priority.js";
import { runDetectors } from "../problems/registry.js";
import {
  defaultStatus,
  DOMAIN_LABELS,
  impactItem,
  problemIdFor,
  TYPE_LABELS,
  windowLabel,
} from "../problems/types.js";
import type { ProblemCandidate, ProblemContext } from "../problems/types.js";

export interface ProblemCenterOptions {
  domain?: ProblemDomain;
}

interface ProblemStateRow {
  domain: ProblemDomain;
  subject_type: string;
  subject_id: string;
  code: string;
  status: Problem["status"];
  owner: string | null;
  due_at: string | null;
  note: string | null;
}

function stateKey(problem: Pick<Problem, "domain" | "subject" | "code">): string {
  return `${problem.domain}|${problem.subject.kind}|${problem.subject.id}|${problem.code}`;
}

function stateId(key: string): string {
  return `pst_${createHash("sha1").update(key).digest("hex").slice(0, 18)}`;
}

function loadStates(orgId: string): Map<string, ProblemStateRow> {
  const rows = getDb()
    .prepare(
      `SELECT domain, subject_type, subject_id, code, status, owner, due_at, note
         FROM problem_states WHERE org_id = ?`,
    )
    .all(orgId) as unknown as ProblemStateRow[];
  const map = new Map<string, ProblemStateRow>();
  for (const row of rows) {
    map.set(`${row.domain}|${row.subject_type}|${row.subject_id}|${row.code}`, row);
  }
  return map;
}

function materialize(candidate: ProblemCandidate, ctx: ProblemContext): Problem {
  const id = problemIdFor(candidate);
  const breakdown =
    candidate.impactCents > 0 && candidate.impactBreakdown.length === 0
      ? [
          impactItem(
            "Impacto estimado",
            candidate.impactCents,
            "estimativa agregada do detector",
          ),
        ]
      : candidate.impactBreakdown;
  const actions =
    candidate.actions.length > 0
      ? candidate.actions.slice(0, 5)
      : [
          {
            title: "Revisar o problema e registrar o próximo passo",
            owner: "Gestão",
            dueAt: addDays(ctx.reference, 3),
            kind: "review" as const,
          },
        ];

  return {
    id,
    domain: candidate.domain,
    code: candidate.code,
    type: candidate.type,
    typeLabel: candidate.typeLabel,
    subject: candidate.subject,
    title: candidate.title,
    summary: candidate.summary,
    predictedWindow: {
      label: windowLabel(candidate.windowDays),
      start: ctx.reference,
      end: addDays(ctx.reference, candidate.windowDays),
      days: candidate.windowDays,
    },
    confidence: candidate.confidence,
    impactCents: candidate.impactCents,
    impactBreakdown: breakdown,
    evidence: candidate.evidence.slice(0, 8),
    actions,
    status: defaultStatus(candidate.windowDays),
    owner: candidate.owner ?? null,
    dueAt: candidate.dueAt ?? actions[0]?.dueAt ?? null,
    studentId: candidate.studentId,
    signals: candidate.signals,
    student: candidate.student,
  };
}

function applyState(problem: Problem, states: Map<string, ProblemStateRow>): Problem {
  const state = states.get(stateKey(problem));
  if (!state) return problem;
  return {
    ...problem,
    status: state.status,
    owner: state.owner ?? problem.owner ?? null,
    dueAt: state.due_at ?? problem.dueAt ?? null,
  };
}

function summarize(problems: Problem[]): ProblemSummary {
  const byType = new Map<ProblemType, { count: number; impactCents: number }>();
  const byDomain = new Map<ProblemDomain, { count: number; impactCents: number }>();

  for (const problem of problems) {
    const typeBucket = byType.get(problem.type) ?? { count: 0, impactCents: 0 };
    typeBucket.count += 1;
    typeBucket.impactCents += problem.impactCents;
    byType.set(problem.type, typeBucket);

    const domainBucket = byDomain.get(problem.domain) ?? { count: 0, impactCents: 0 };
    domainBucket.count += 1;
    domainBucket.impactCents += problem.impactCents;
    byDomain.set(problem.domain, domainBucket);
  }

  const domainSummary: ProblemDomainSummary[] = [...byDomain.entries()]
    .map(([domain, value]) => ({
      domain,
      label: DOMAIN_LABELS[domain],
      count: value.count,
      impactCents: value.impactCents,
    }))
    .sort((a, b) => b.impactCents - a.impactCents || b.count - a.count);

  return {
    total: problems.length,
    open: problems.filter((problem) => problem.status === "open").length,
    impactCents: problems.reduce((sum, problem) => sum + problem.impactCents, 0),
    byType: [...byType.entries()]
      .map(([type, value]) => ({
        type,
        label: TYPE_LABELS[type],
        count: value.count,
        impactCents: value.impactCents,
      }))
      .sort((a, b) => b.impactCents - a.impactCents),
    byDomain: domainSummary,
  };
}

function buildHeadline(problems: Problem[], summary: ProblemSummary, horizonDays: number): string {
  if (problems.length === 0) {
    return "Nenhum problema crítico nesta janela. Continue monitorando.";
  }
  const compound = problems.filter((problem) => problem.type === "compound").length;
  const domains = new Set(problems.map((problem) => problem.domain)).size;
  return `${problems.length} ${problems.length === 1 ? "problema" : "problemas"} na janela de ${horizonDays} dias, ${formatBRL(
    summary.impactCents,
  )} em jogo${compound > 0 ? ` · ${compound} composto(s)` : ""}${
    domains > 1 ? ` · ${domains} domínios` : ""
  }.`;
}

function computeAll(orgId: string, options: ProblemCenterOptions = {}): {
  ctx: ProblemContext;
  problems: Problem[];
} {
  const ctx = loadProblemContext(orgId);
  const candidates = runDetectors(ctx);
  const filtered = options.domain
    ? candidates.filter((candidate) => candidate.domain === options.domain)
    : candidates;
  const horizon = Math.max(90, ...filtered.map((candidate) => candidate.windowDays));

  const prioritized = prioritizeCandidates(
    filtered,
    horizon,
    Number.MAX_SAFE_INTEGER,
  );
  return {
    ctx,
    problems: prioritized.map((candidate) => materialize(candidate, ctx)),
  };
}

/**
 * Fachada do motor: calcula problemas dos módulos habilitados, aplica o estado
 * persistido e devolve o resumo que a central consome.
 */
export function getProblemCenter(
  orgId: string,
  horizonDays = 7,
  options: ProblemCenterOptions = {},
): ProblemCenterResponse {
  const ctx = loadProblemContext(orgId);
  const org: OrgSummary = getOrgSummary(orgId);
  const candidates = runDetectors(ctx);
  const states = loadStates(orgId);

  const visible = (list: Problem[]): Problem[] =>
    list.filter((problem) => problem.status !== "resolved" && problem.status !== "dismissed");

  // O resumo por domínio é sempre global; o filtro recorta apenas a lista.
  const allProblems = visible(
    prioritizeCandidates(candidates, horizonDays, 24).map((candidate) =>
      applyState(materialize(candidate, ctx), states),
    ),
  );
  const summary = summarize(allProblems);

  const problems = options.domain
    ? visible(
        prioritizeCandidates(
          candidates.filter((candidate) => candidate.domain === options.domain),
          horizonDays,
          24,
        ).map((candidate) => applyState(materialize(candidate, ctx), states)),
      )
    : allProblems;

  const modules: ModuleSummary[] = moduleSummaries(ctx.org.plan, ctx.org.modulesJson);

  return {
    org,
    horizonDays,
    generatedAt: nowISO(),
    headline: buildHeadline(
      problems,
      options.domain ? summarize(problems) : summary,
      horizonDays,
    ),
    summary,
    modules,
    problems,
  };
}

/**
 * Atualiza o estado persistido de um problema calculável. Retorna `null`
 * quando o id não corresponde a nenhum problema do horizonte completo.
 */
export function updateProblemState(
  orgId: string,
  problemId: string,
  input: UpdateProblemStateRequest,
): Problem | null {
  if (!/^prb_[A-Za-z0-9_.-]+$/.test(problemId)) return null;

  const { ctx, problems } = computeAll(orgId);
  const problem = problems.find((item) => item.id === problemId);
  if (!problem) return null;

  const key = stateKey(problem);
  const existing = getDb()
    .prepare(
      `SELECT owner, due_at, note FROM problem_states
        WHERE org_id = ? AND domain = ? AND subject_type = ? AND subject_id = ? AND code = ?`,
    )
    .get(orgId, problem.domain, problem.subject.kind, problem.subject.id, problem.code) as
    | { owner: string | null; due_at: string | null; note: string | null }
    | undefined;

  const owner = input.owner ?? existing?.owner ?? problem.owner ?? null;
  const dueAt = existing?.due_at ?? problem.dueAt ?? null;
  const note = input.note ?? existing?.note ?? null;
  const updatedAt = nowISO();

  getDb()
    .prepare(
      `INSERT INTO problem_states
         (id, org_id, domain, subject_type, subject_id, code, status, owner, due_at, note, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (org_id, domain, subject_type, subject_id, code)
       DO UPDATE SET status = excluded.status, owner = excluded.owner,
                     due_at = excluded.due_at, note = excluded.note,
                     updated_at = excluded.updated_at`,
    )
    .run(
      stateId(key),
      orgId,
      problem.domain,
      problem.subject.kind,
      problem.subject.id,
      problem.code,
      input.status,
      owner,
      dueAt,
      note,
      updatedAt,
    );

  return {
    ...problem,
    status: input.status,
    owner,
    dueAt,
  };
}
