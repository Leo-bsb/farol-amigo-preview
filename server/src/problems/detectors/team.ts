import type { ProblemAction } from "../../../../shared/contracts.js";
import { addDays, diffDays, formatBRL, slugify } from "../../lib/format.js";
import type {
  DetectorContext,
  ProblemCandidate,
  ProblemDetector,
  StudentRecord,
} from "../types.js";
import { impactItem, makeCandidate } from "../types.js";

const WEEKLY_CONTACT_TARGET = 5;

function studentActions(reference: string, kind: "assign" | "contact"): ProblemAction[] {
  if (kind === "assign") {
    return [
      {
        title: "Atribuir um responsável pelo aluno",
        owner: "Gestão",
        dueAt: addDays(reference, 1),
        kind: "assign",
      },
      {
        title: "Registrar o primeiro contato",
        owner: "Responsável designado",
        dueAt: addDays(reference, 2),
        kind: "contact",
      },
    ];
  }
  return [
    {
      title: "Retomar o contato e registrar o desfecho",
      owner: "Responsável atual",
      dueAt: addDays(reference, 1),
      kind: "contact",
    },
  ];
}

function studentCandidate(
  ctx: DetectorContext,
  student: StudentRecord,
  code: "student_without_owner" | "followup_overdue",
  detail: string,
): ProblemCandidate {
  const isOwner = code === "student_without_owner";
  return makeCandidate({
    domain: "team",
    code,
    type: "team",
    subject: { kind: "student", id: student.id, label: student.name },
    title: isOwner
      ? `${student.name} está em risco alto sem responsável`
      : `Follow-up de ${student.name} está vencido`,
    summary: detail,
    windowDays: 7,
    confidence: "high",
    impactCents: student.queueItem?.valueAtRiskCents ?? student.planValueCents,
    impactBreakdown: [
      impactItem(
        isOwner ? "Risco sem dono" : "Risco sem retorno",
        student.queueItem?.valueAtRiskCents ?? student.planValueCents,
        `valor em risco de ${formatBRL(
          student.queueItem?.valueAtRiskCents ?? student.planValueCents,
        )}`,
      ),
    ],
    evidence: [
      {
        code,
        label: isOwner ? "Aluno sem responsável" : "Contato sem retorno",
        detail,
        source: "actions",
      },
    ],
    actions: studentActions(ctx.reference, isOwner ? "assign" : "contact"),
    signals: [code],
    studentId: student.id,
    student: student.queueItem,
  });
}

/**
 * Equipe — melhor esforço sem autenticação real. O dono é aproximado por
 * `created_by`/instrutor da turma. Sem papéis, não há como medir SLA de
 * resposta com precisão; por isso ficam de fora `slow_response` e metas
 * individuais rígidas.
 */
export const teamDetector: ProblemDetector = {
  id: "team",
  domain: "team",
  detect(ctx) {
    const candidates: ProblemCandidate[] = [];
    const reference = ctx.reference;

    for (const queueItem of ctx.queue) {
      const student = ctx.students.get(queueItem.id);
      if (!student) continue;
      const lastAction = ctx.lastActionByStudent.get(student.id);

      if (queueItem.riskBand === "high" && !lastAction) {
        candidates.push(
          studentCandidate(
            ctx,
            student,
            "student_without_owner",
            `Aluno de risco alto desde a última varredura, sem contato registrado nos últimos 90 dias.`,
          ),
        );
        continue;
      }

      if (!lastAction) continue;
      const age = Math.max(0, diffDays(lastAction.createdAt.slice(0, 10), reference));
      const awaiting =
        lastAction.outcome === "pending" ||
        lastAction.outcome === "reached" ||
        lastAction.outcome === "no_answer";
      if (awaiting && age > 5) {
        candidates.push(
          studentCandidate(
            ctx,
            student,
            "followup_overdue",
            `Último contato por ${lastAction.kind} em ${lastAction.createdAt.slice(
              0,
              10,
            )} (${age} dias) sem retorno.`,
          ),
        );
      }
    }

    /* Volume semanal por pessoa, aproximado por created_by. */
    const authors = new Set<string>();
    for (const action of ctx.actions) {
      if (action.createdBy.trim()) authors.add(action.createdBy.trim());
    }
    for (const item of ctx.queue) {
      if (item.instructor) authors.add(item.instructor);
    }

    const weekCutoff = addDays(reference, -7);
    const volume7d = new Map<string, number>();
    const volume30d = new Map<string, number>();
    for (const action of ctx.actions) {
      const author = action.createdBy.trim();
      if (!author) continue;
      volume30d.set(author, (volume30d.get(author) ?? 0) + 1);
      if (action.createdAt.slice(0, 10) >= weekCutoff) {
        volume7d.set(author, (volume7d.get(author) ?? 0) + 1);
      }
    }

    let lowVolume = 0;
    for (const author of authors) {
      if (lowVolume >= 10) break;
      const count = volume7d.get(author) ?? 0;
      if (count >= WEEKLY_CONTACT_TARGET) continue;
      lowVolume += 1;
      candidates.push(
        makeCandidate({
          domain: "team",
          code: "low_contact_volume",
          type: "team",
          subject: {
            kind: "employee",
            id: `emp_${slugify(author)}`,
            label: author,
          },
          title: `${author} registrou ${count} contatos na semana`,
          summary: `Abaixo da meta operacional de ${WEEKLY_CONTACT_TARGET} contatos por semana.`,
          windowDays: 7,
          confidence: "medium",
          impactCents: 0,
          impactBreakdown: [],
          evidence: [
            {
              code: "low_contact_volume",
              label: "Volume semanal abaixo da meta",
              detail: `${count} contatos nos últimos 7 dias · meta ${WEEKLY_CONTACT_TARGET}`,
              source: "actions",
            },
          ],
          actions: [
            {
              title: "Revisar a rotina de contatos da semana",
              owner: "Gestão",
              dueAt: addDays(reference, 3),
              kind: "review",
            },
          ],
          signals: ["low_contact_volume"],
        }),
      );
    }

    const total30d = [...volume30d.values()].reduce((sum, value) => sum + value, 0);
    const uneven = [...volume30d.entries()]
      .filter(([, count]) => total30d > 0 && count / total30d > 0.6)
      .sort((a, b) => b[1] - a[1])[0];
    if (uneven) {
      const [author, count] = uneven;
      candidates.push(
        makeCandidate({
          domain: "team",
          code: "uneven_load",
          type: "team",
          subject: {
            kind: "employee",
            id: `emp_${slugify(author)}`,
            label: author,
          },
          title: `${author} concentra ${Math.round((count / total30d) * 100)}% dos contatos`,
          summary: `${count} de ${total30d} contatos nos últimos 30 dias ficaram com uma pessoa.`,
          windowDays: 30,
          confidence: "low",
          impactCents: 0,
          impactBreakdown: [],
          evidence: [
            {
              code: "uneven_load",
              label: "Carga concentrada",
              detail: `${count}/${total30d} contatos · ${Math.round((count / total30d) * 100)}%`,
              source: "actions",
            },
          ],
          actions: [
            {
              title: "Redistribuir a carteira de contatos",
              owner: "Gestão",
              dueAt: addDays(reference, 14),
              kind: "assign",
            },
          ],
          signals: ["uneven_load"],
        }),
      );
    }

    return candidates;
  },
};
