import type { ProblemAction, ProblemEvidence } from "../../../../shared/contracts.js";
import {
  addDays,
  diffDays,
  formatBRL,
  formatTimeLabel,
  slugify,
  weekdayLabel,
} from "../../lib/format.js";
import type {
  ClassRecord,
  DetectorContext,
  ProblemCandidate,
  ProblemDetector,
} from "../types.js";
import { impactItem, makeCandidate } from "../types.js";

const INSTRUCTOR_STUDENT_LIMIT = 350;
const UNDERFILLED_RATIO = 0.4;
const NO_SHOW_RATIO = 0.3;

function timeToMinutes(time: string): number {
  const [hour, minute] = time.split(":").map(Number);
  return (hour ?? 0) * 60 + (minute ?? 0);
}

function slotLabel(klass: ClassRecord): string {
  return `${weekdayLabel(klass.weekday, true)} ${formatTimeLabel(klass.startTime)}`;
}

function classActions(owner: string, reference: string): ProblemAction[] {
  return [
    {
      title: "Remanejar alunos ou fundir a turma",
      owner,
      dueAt: addDays(reference, 3),
      kind: "schedule",
    },
    {
      title: "Revisar grade e divulgar o horário",
      owner: "Coordenação",
      dueAt: addDays(reference, 7),
      kind: "review",
    },
  ];
}

function buildClassCandidate(
  ctx: DetectorContext,
  klass: ClassRecord,
  signals: string[],
  evidence: ProblemEvidence[],
  breakdown: ReturnType<typeof impactItem>[],
  title: string,
  summary: string,
): ProblemCandidate {
  return makeCandidate({
    domain: "occupancy",
    code: signals[0] ?? "class_underfilled",
    type: "occupancy",
    subject: {
      kind: "class",
      id: klass.id,
      label: klass.name,
    },
    title,
    summary,
    windowDays: 30,
    confidence: signals.includes("class_underfilled") ? "high" : "medium",
    impactCents: breakdown.reduce((sum, item) => sum + item.cents, 0),
    impactBreakdown: breakdown,
    evidence,
    actions: classActions(klass.instructor, ctx.reference),
    signals,
  });
}

/**
 * Ocupação: turma vazia, no-show, fila no lugar errado, aluno sem turma,
 * conflito de horário e professor sobrecarregado.
 */
export const occupancyDetector: ProblemDetector = {
  id: "occupancy",
  domain: "occupancy",
  detect(ctx) {
    const candidates: ProblemCandidate[] = [];
    const reference = ctx.reference;
    const orgTicket = (() => {
      const values = [...ctx.students.values()].map((student) => student.planValueCents);
      if (values.length === 0) return 0;
      return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
    })();

    for (const klass of ctx.classes.values()) {
      const ticket = klass.avgTicketCents > 0 ? klass.avgTicketCents : orgTicket;
      const occupancy = klass.capacity > 0 ? klass.enrolled / klass.capacity : 1;
      const signals: string[] = [];
      const evidence: ProblemEvidence[] = [];
      const breakdown: ReturnType<typeof impactItem>[] = [];
      let title = "";
      let summary = "";

      const startedLongAgo =
        klass.firstEnrollmentAt !== null &&
        diffDays(klass.firstEnrollmentAt, reference) >= 21;
      const observedWeeks = klass.weeks
        .slice(-3)
        .filter((week) => week.present + week.absent > 0);
      const lowForThreeWeeks =
        observedWeeks.length === 0 ||
        observedWeeks.every(
          (week) => klass.capacity > 0 && week.present / klass.capacity < UNDERFILLED_RATIO,
        );

      if (klass.capacity > 0 && occupancy < UNDERFILLED_RATIO && startedLongAgo && lowForThreeWeeks) {
        const emptySeats = Math.max(0, klass.capacity - klass.enrolled);
        signals.push("class_underfilled");
        evidence.push({
          code: "class_underfilled",
          label: "Ocupação abaixo de 40%",
          detail: `${klass.enrolled}/${klass.capacity} matriculados (${Math.round(
            occupancy * 100,
          )}%) por pelo menos 3 semanas · ${slotLabel(klass)}`,
          source: "enrollments",
        });
        if (ticket > 0) {
          breakdown.push(
            impactItem(
              "Vagas ociosas",
              emptySeats * ticket * 4,
              `${emptySeats} vagas × ${formatBRL(ticket)} × 4 semanas`,
            ),
          );
        }
        title = `${klass.name} está com ${Math.round(occupancy * 100)}% de ocupação`;
        summary = `${emptySeats} ${emptySeats === 1 ? "vaga" : "vagas"} sem receita em ${
          slotLabel(klass)
        }.`;
      }

      const attendanceTotal = klass.attendancePresent28d + klass.attendanceAbsent28d;
      const noShowRatio = attendanceTotal > 0 ? klass.attendanceAbsent28d / attendanceTotal : 0;
      if (attendanceTotal >= 10 && noShowRatio > NO_SHOW_RATIO) {
        signals.push("class_no_show");
        evidence.push({
          code: "class_no_show",
          label: "No-show acima de 30%",
          detail: `${klass.attendanceAbsent28d} faltas em ${attendanceTotal} presenças registradas nas últimas 4 semanas`,
          source: "attendance",
        });
        if (ticket > 0) {
          breakdown.push(
            impactItem(
              "Faltas não avisadas",
              klass.attendanceAbsent28d * ticket,
              `${klass.attendanceAbsent28d} faltas × ${formatBRL(ticket)}`,
            ),
          );
        }
        if (!title) {
          title = `${klass.name} tem ${Math.round(noShowRatio * 100)}% de no-show`;
          summary = `A turma perde ${klass.attendanceAbsent28d} presenças por mês em ${slotLabel(klass)}.`;
        }
      }

      if (klass.waitlistCount > 0) {
        const start = timeToMinutes(klass.startTime);
        const alternatives = [...ctx.classes.values()]
          .filter(
            (other) =>
              other.id !== klass.id &&
              other.unitId === klass.unitId &&
              other.weekday === klass.weekday &&
              Math.abs(timeToMinutes(other.startTime) - start) <= 120 &&
              other.capacity > other.enrolled,
          )
          .sort((a, b) => b.capacity - b.enrolled - (a.capacity - a.enrolled));
        const target = alternatives[0];
        if (target) {
          const vacancies = Math.max(0, target.capacity - target.enrolled);
          const movable = Math.min(klass.waitlistCount, vacancies);
          signals.push("class_waitlist_mismatch");
          evidence.push({
            code: "class_waitlist_mismatch",
            label: "Fila e vaga no mesmo horário",
            detail: `${klass.waitlistCount} na fila de ${klass.name} · ${vacancies} vagas em ${target.name} (${slotLabel(
              target,
            )})`,
            source: "class_waitlist",
          });
          if (ticket > 0 && movable > 0) {
            breakdown.push(
              impactItem(
                "Vagas preenchíveis",
                movable * ticket * 4,
                `${movable} alunos remanejados × ${formatBRL(ticket)} × 4 semanas`,
              ),
            );
          }
          title = title || `Fila em ${klass.name}, vaga em ${target.name}`;
          summary =
            summary ||
            `${klass.waitlistCount} alunos esperam por ${klass.name}; ${target.name} tem ${vacancies} vagas no mesmo dia.`;
        }
      }

      if (signals.length > 0) {
        candidates.push(
          buildClassCandidate(ctx, klass, signals, evidence, breakdown, title, summary),
        );
      }
    }

    /* Aluno ativo sem turma há 14+ dias. */
    let withoutClass = 0;
    for (const student of ctx.students.values()) {
      if (withoutClass >= 20) break;
      if (ctx.claimedStudentIds.has(student.id)) continue;
      const enrollments = ctx.enrollmentsByStudent.get(student.id) ?? [];
      if (enrollments.length > 0) continue;
      if (diffDays(student.joinedAt, reference) < 14) continue;

      withoutClass += 1;
      candidates.push(
        makeCandidate({
          domain: "occupancy",
          code: "student_without_class",
          type: "occupancy",
          subject: { kind: "student", id: student.id, label: student.name },
          title: `${student.name} está sem turma há mais de 14 dias`,
          summary: `Aluno ativo desde ${student.joinedAt} sem matrícula em turma ativa.`,
          windowDays: 7,
          confidence: "high",
          impactCents: student.planValueCents,
          impactBreakdown: [
            impactItem(
              "Mensalidade sem turma",
              student.planValueCents,
              `1 mensalidade de ${formatBRL(student.planValueCents)}`,
            ),
          ],
          evidence: [
            {
              code: "student_without_class",
              label: "Sem turma ativa",
              detail: "Nenhuma matrícula ativa encontrada para o aluno.",
              source: "enrollments",
            },
          ],
          actions: [
            {
              title: "Alocar o aluno em uma turma compatível",
              owner: "Coordenação",
              dueAt: addDays(reference, 2),
              kind: "schedule",
            },
          ],
          signals: ["student_without_class"],
          studentId: student.id,
          student: student.queueItem,
        }),
      );
    }

    /* Duas turmas no mesmo dia e horário para o mesmo aluno. */
    let conflicts = 0;
    for (const student of ctx.students.values()) {
      if (conflicts >= 20) break;
      if (ctx.claimedStudentIds.has(student.id)) continue;
      const enrolled = ctx.enrollmentsByStudent.get(student.id) ?? [];
      if (enrolled.length < 2) continue;

      const bySlot = new Map<string, ClassRecord[]>();
      for (const enrollment of enrolled) {
        const klass = ctx.classes.get(enrollment.classId);
        if (!klass) continue;
        const key = `${klass.weekday}|${klass.startTime}`;
        const list = bySlot.get(key) ?? [];
        list.push(klass);
        bySlot.set(key, list);
      }
      const conflict = [...bySlot.values()].find((list) => list.length > 1);
      if (!conflict) continue;

      conflicts += 1;
      const names = conflict.map((klass) => klass.name).join(" / ");
      candidates.push(
        makeCandidate({
          domain: "occupancy",
          code: "schedule_conflict",
          type: "occupancy",
          subject: { kind: "student", id: student.id, label: student.name },
          title: `${student.name} tem duas turmas no mesmo horário`,
          summary: `${names} ocorrem em ${slotLabel(conflict[0] as ClassRecord)}.`,
          windowDays: 7,
          confidence: "high",
          impactCents: 0,
          impactBreakdown: [],
          evidence: [
            {
              code: "schedule_conflict",
              label: "Conflito de grade",
              detail: `${conflict.length} turmas em ${slotLabel(conflict[0] as ClassRecord)}`,
              source: "enrollments",
            },
          ],
          actions: [
            {
              title: "Corrigir a matrícula em conflito",
              owner: "Coordenação",
              dueAt: addDays(reference, 2),
              kind: "schedule",
            },
          ],
          signals: ["schedule_conflict"],
          studentId: student.id,
          student: student.queueItem,
        }),
      );
    }

    /* Professor acima do limite de alunos distintos ativos. */
    const byInstructor = new Map<
      string,
      { studentIds: Set<string>; classes: number }
    >();
    for (const klass of ctx.classes.values()) {
      const bucket = byInstructor.get(klass.instructor) ?? {
        studentIds: new Set<string>(),
        classes: 0,
      };
      for (const enrollment of ctx.enrollmentsByClass.get(klass.id) ?? []) {
        bucket.studentIds.add(enrollment.studentId);
      }
      bucket.classes += 1;
      byInstructor.set(klass.instructor, bucket);
    }
    for (const [instructor, bucket] of byInstructor) {
      const studentCount = bucket.studentIds.size;
      if (studentCount <= INSTRUCTOR_STUDENT_LIMIT) continue;
      candidates.push(
        makeCandidate({
          domain: "occupancy",
          code: "instructor_overload",
          type: "occupancy",
          subject: {
            kind: "employee",
            id: `emp_${slugify(instructor)}`,
            label: instructor,
          },
          title: `${instructor} acompanha ${studentCount} alunos`,
          summary: `Acima do limite operacional de ${INSTRUCTOR_STUDENT_LIMIT} alunos por professor em ${bucket.classes} turmas.`,
          windowDays: 30,
          confidence: "low",
          impactCents: 0,
          impactBreakdown: [],
          evidence: [
            {
              code: "instructor_overload",
              label: "Carga acima do limite",
              detail: `${studentCount} alunos distintos em ${bucket.classes} turmas · limite ${INSTRUCTOR_STUDENT_LIMIT}`,
              source: "enrollments",
            },
          ],
          actions: [
            {
              title: "Redistribuir turmas entre professores",
              owner: "Coordenação",
              dueAt: addDays(reference, 14),
              kind: "assign",
            },
          ],
          signals: ["instructor_overload"],
        }),
      );
    }

    return candidates;
  },
};
