import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type {
  AssessmentStatus,
  TrainingPlanStatus,
  TrainingStudent,
} from "@shared/contracts";
import {
  CalendarCheck,
  CalendarClock,
  ChevronDown,
  CircleAlert,
  CircleCheckBig,
  Dumbbell,
  LoaderCircle,
  RefreshCw,
  TriangleAlert,
  UserRoundCheck,
  X,
} from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { SegmentedControl } from "@/components/SegmentedControl";
import { Skeleton } from "@/components/Skeleton";
import { StatCard } from "@/components/StatCard";
import { StudentDrawer } from "@/components/StudentDrawer";
import { createAssessment, errorMessage, getTrainingOverview, upsertTrainingPlan } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useAsync, usePageTitle, useToast } from "@/lib/hooks";
import {
  formatDateShort,
  formatNumber,
  formatPct,
  plural,
  relativeDay,
  relativeTime,
} from "@/lib/format";

type StatusFilter =
  | "all"
  | "missing"
  | "stale"
  | "assessment_overdue"
  | "assessment_due"
  | "adherence_low";

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "Todos" },
  { value: "missing", label: "Sem plano" },
  { value: "stale", label: "Plano vencido" },
  { value: "assessment_overdue", label: "Avaliação vencida" },
  { value: "assessment_due", label: "Reavaliação próxima" },
  { value: "adherence_low", label: "Aderência baixa" },
];

const ASSESSMENT_TYPES = [
  { value: "initial", label: "Inicial" },
  { value: "periodic", label: "Periódica" },
  { value: "return", label: "Retorno" },
  { value: "other", label: "Outra" },
];

type Tone = "neutral" | "positive" | "warning" | "danger" | "brand";

const TONE: Record<Tone, string> = {
  neutral: "border-ink-200 bg-ink-50 text-ink-600",
  positive: "border-ok-500/25 bg-ok-50 text-ok-700",
  warning: "border-warn-500/25 bg-warn-50 text-warn-700",
  danger: "border-danger-500/25 bg-danger-50 text-danger-700",
  brand: "border-brand-200 bg-brand-50 text-brand-700",
};

const PLAN_META: Record<TrainingPlanStatus, { label: string; tone: Tone }> = {
  active: { label: "Ativo", tone: "positive" },
  stale: { label: "Desatualizado", tone: "warning" },
  missing: { label: "Sem plano", tone: "danger" },
};

const ASSESSMENT_META: Record<AssessmentStatus, { label: string; tone: Tone }> = {
  ok: { label: "Em dia", tone: "positive" },
  due: { label: "Vence em breve", tone: "warning" },
  overdue: { label: "Vencida", tone: "danger" },
  missing: { label: "Sem avaliação", tone: "neutral" },
};

function Pill({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-[3px] border px-1.5 py-[3px] font-mono text-[9px] uppercase tracking-[0.08em]",
        TONE[tone],
      )}
    >
      {children}
    </span>
  );
}

function matchesStatus(student: TrainingStudent, filter: StatusFilter): boolean {
  switch (filter) {
    case "all":
      return true;
    case "missing":
      return student.planStatus === "missing";
    case "stale":
      return student.planStatus === "stale";
    case "assessment_overdue":
      return (
        student.assessmentStatus === "overdue" ||
        student.flags.includes("assessment_overdue")
      );
    case "assessment_due":
      return student.assessmentStatus === "due" || student.flags.includes("assessment_due_soon");
    case "adherence_low":
      return (
        student.flags.includes("adherence_low") ||
        (student.adherencePct !== null && student.adherencePct < 60)
      );
  }
}

function isoDay(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function todayISO(): string {
  return isoDay(new Date());
}

function daysFromTodayISO(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return isoDay(date);
}

function toDateInput(value: string | null | undefined): string {
  if (!value) return "";
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim());
  return match ? match[1] : "";
}

export function Training() {
  usePageTitle("Treino e reavaliação");
  const toast = useToast();
  const { data, error, loading, reload } = useAsync(() => getTrainingOverview(), []);

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [instructorFilter, setInstructorFilter] = useState("");
  const [openStudentId, setOpenStudentId] = useState<string | null>(null);
  const [planStudent, setPlanStudent] = useState<TrainingStudent | null>(null);
  const [assessmentStudent, setAssessmentStudent] = useState<TrainingStudent | null>(null);

  const items = data?.items ?? [];
  const summary = data?.summary;

  const instructorOptions = useMemo(() => {
    const names = new Set<string>();
    for (const instructor of data?.instructors ?? []) names.add(instructor.name);
    for (const student of data?.items ?? []) {
      if (student.instructor) names.add(student.instructor);
    }
    return [...names].sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [data]);

  const visible = useMemo(
    () =>
      items.filter(
        (student) =>
          matchesStatus(student, statusFilter) &&
          (instructorFilter === "" ||
            (student.instructor ?? "Sem professor") === instructorFilter),
      ),
    [items, statusFilter, instructorFilter],
  );

  function countFor(filter: StatusFilter): number {
    const byInstructor = items.filter(
      (student) =>
        instructorFilter === "" ||
        (student.instructor ?? "Sem professor") === instructorFilter,
    );
    if (filter === "all") return byInstructor.length;
    return byInstructor.filter((student) => matchesStatus(student, filter)).length;
  }

  function clearFilters() {
    setStatusFilter("all");
    setInstructorFilter("");
  }

  function handleRefresh() {
    reload();
    toast.push("Buscando a situação atual de treino e reavaliação.", "info");
  }

  const hasFilters = statusFilter !== "all" || instructorFilter !== "";

  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="Pro v2 · treino"
        title="Treino e reavaliação"
        subtitle="Plano ativo, revisão marcada e reavaliação feita. O Farol acompanha a rotina do aluno e do professor — não prescreve treino."
        actions={
          <button
            type="button"
            onClick={handleRefresh}
            disabled={loading}
            className="btn btn-outline btn-sm"
            aria-label="Atualizar treino e reavaliação"
          >
            <RefreshCw
              size={13}
              className={loading ? "animate-spin" : undefined}
              aria-hidden="true"
            />
            Atualizar
          </button>
        }
      />

      {summary ? (
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Alunos com plano"
            value={formatNumber(summary.withPlan)}
            hint={`${formatNumber(summary.planMissing)} sem plano de ${formatNumber(
              summary.activeStudents,
            )} ativos`}
            icon={<Dumbbell size={15} className="text-brand-600" aria-hidden="true" />}
          />
          <StatCard
            label="Planos vencidos"
            value={formatNumber(summary.planStale)}
            hint="Atualização há mais de 90 dias"
            icon={
              <TriangleAlert
                size={15}
                className={summary.planStale > 0 ? "text-warn-500" : "text-ok-500"}
                aria-hidden="true"
              />
            }
          />
          <StatCard
            label="Avaliações vencidas"
            value={formatNumber(summary.assessmentOverdue)}
            hint="Reavaliação há mais de 120 dias"
            icon={
              <CalendarClock
                size={15}
                className={summary.assessmentOverdue > 0 ? "text-danger-500" : "text-ok-500"}
                aria-hidden="true"
              />
            }
          />
          <StatCard
            label="Reavaliações próximas"
            value={formatNumber(summary.assessmentDueSoon)}
            hint="Vencem em até 7 dias"
            icon={<CalendarCheck size={15} className="text-beam-600" aria-hidden="true" />}
          />
        </div>
      ) : null}

      <section
        className="mt-4 flex flex-col gap-3 border border-ink-100 bg-[#FFFDF8] px-4 py-3 lg:flex-row lg:items-end lg:justify-between"
        aria-label="Filtros de treino"
      >
        <div className="min-w-0">
          <p className="mb-1.5 font-mono text-[8.5px] uppercase tracking-[0.14em] text-ink-500">
            Situação
          </p>
          <SegmentedControl
            ariaLabel="Filtrar por situação de treino"
            value={statusFilter}
            onChange={(value) => setStatusFilter(value as StatusFilter)}
            className="flex-wrap"
            options={STATUS_OPTIONS.map((option) => ({
              value: option.value,
              label: option.label,
              count: data ? countFor(option.value) : undefined,
            }))}
          />
        </div>

        <div className="w-full sm:w-56">
          <label
            htmlFor="training-instructor"
            className="mb-1.5 block font-mono text-[8.5px] uppercase tracking-[0.14em] text-ink-500"
          >
            Professor
          </label>
          <div className="relative">
            <select
              id="training-instructor"
              value={instructorFilter}
              onChange={(event) => setInstructorFilter(event.target.value)}
              className="field h-8 w-full appearance-none pr-7 text-[11.5px]"
              aria-label="Filtrar por professor"
            >
              <option value="">Todos os professores</option>
              {instructorOptions.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
            <ChevronDown
              size={12}
              className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-500"
              aria-hidden="true"
            />
          </div>
        </div>
      </section>

      {error && data ? (
        <p
          role="status"
          className="mt-3 border border-danger-500/25 bg-danger-50 px-3 py-2 text-[11.5px] leading-relaxed text-danger-700"
        >
          Não foi possível atualizar o treino: {error}
        </p>
      ) : null}

      {error && !data ? (
        <div className="mt-6">
          <EmptyState
            icon={<TriangleAlert size={18} aria-hidden="true" />}
            title="Não foi possível carregar o treino"
            description={error}
            action={
              <button type="button" className="btn btn-primary btn-sm" onClick={reload}>
                Tentar de novo
              </button>
            }
          />
        </div>
      ) : loading && !data ? (
        <div className="mt-4 space-y-3" aria-busy="true" aria-label="Carregando treino">
          <Skeleton className="h-16 w-full" />
          <div className="hidden md:block">
            {Array.from({ length: 6 }).map((_, index) => (
              <Skeleton key={index} className="mb-2 h-12 w-full" />
            ))}
          </div>
          <div className="space-y-2 md:hidden">
            {Array.from({ length: 4 }).map((_, index) => (
              <Skeleton key={index} className="h-36 w-full" />
            ))}
          </div>
        </div>
      ) : data ? (
        <>
          <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-[20px] font-medium text-ink-900">
                Alunos em acompanhamento
              </h2>
              <p className="mt-1 max-w-[680px] text-[11.5px] leading-relaxed text-ink-500">
                {formatNumber(visible.length)} de {formatNumber(items.length)}{" "}
                {plural(items.length, "aluno", "alunos")}
                {statusFilter === "all"
                  ? " em todos os planos"
                  : ` com o filtro ${
                      STATUS_OPTIONS.find((option) => option.value === statusFilter)?.label ??
                      "selecionado"
                    }`}
                {instructorFilter ? ` · professor ${instructorFilter}` : ""}.
              </p>
            </div>
            {loading ? (
              <span className="inline-flex items-center gap-1.5 font-mono text-[8.5px] uppercase tracking-[0.1em] text-ink-500">
                <RefreshCw size={10} className="animate-spin" aria-hidden="true" />
                Atualizando
              </span>
            ) : null}
          </div>

          {visible.length === 0 ? (
            <div className="card mt-3">
              <EmptyState
                icon={
                  hasFilters ? (
                    <CircleAlert size={18} aria-hidden="true" />
                  ) : (
                    <CircleCheckBig size={18} aria-hidden="true" />
                  )
                }
                title={
                  hasFilters
                    ? "Nenhum aluno com esses filtros"
                    : "Nenhum aluno em acompanhamento"
                }
                description={
                  hasFilters
                    ? "Troque a situação ou o professor para ver outros alunos. Os filtros também podem ser limpos."
                    : "Quando houver alunos ativos com plano ou avaliação, eles aparecem aqui."
                }
                action={
                  hasFilters ? (
                    <button type="button" className="btn btn-outline btn-sm" onClick={clearFilters}>
                      Limpar filtros
                    </button>
                  ) : null
                }
              />
            </div>
          ) : (
            <>
              {/* Desktop */}
              <div className="card mt-3 hidden overflow-hidden md:block">
                <div className={cn("overflow-x-auto", loading && "opacity-60")}>
                  <table className="table-farol min-w-[940px]">
                    <thead>
                      <tr>
                        <th className="!pl-4">Aluno</th>
                        <th>Professor</th>
                        <th>Plano</th>
                        <th>Avaliação</th>
                        <th>Aderência</th>
                        <th className="!pr-4 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visible.map((student) => {
                        const plan = PLAN_META[student.planStatus];
                        const assessment = ASSESSMENT_META[student.assessmentStatus];
                        return (
                          <tr key={student.studentId}>
                            <td className="!pl-4">
                              <button
                                type="button"
                                onClick={() => setOpenStudentId(student.studentId)}
                                className="max-w-[240px] text-left"
                                aria-label={`Abrir ficha de ${student.name}`}
                              >
                                <p className="truncate text-[12.5px] font-medium text-ink-900 hover:text-brand-700">
                                  {student.name}
                                </p>
                                <p className="truncate font-mono text-[9px] uppercase tracking-[0.05em] text-ink-500">
                                  {student.unitName} · {student.planName}
                                </p>
                              </button>
                            </td>
                            <td className="text-[11.5px] text-ink-700">
                              {student.instructor ?? (
                                <span className="text-ink-500">Sem professor</span>
                              )}
                            </td>
                            <td>
                              <Pill tone={plan.tone}>{plan.label}</Pill>
                              <p className="mt-1 text-[10px] text-ink-500">
                                {student.planUpdatedAt
                                  ? `atualizado ${relativeDay(student.planUpdatedAt)}`
                                  : "sem atualização"}
                                {student.nextReviewAt
                                  ? ` · revisar ${formatDateShort(student.nextReviewAt)}`
                                  : ""}
                              </p>
                            </td>
                            <td>
                              <Pill tone={assessment.tone}>{assessment.label}</Pill>
                              <p className="mt-1 text-[10px] text-ink-500">
                                {student.lastAssessmentAt
                                  ? `última ${formatDateShort(student.lastAssessmentAt)}`
                                  : "nunca avaliado"}
                                {student.assessmentDueAt
                                  ? ` · vence ${formatDateShort(student.assessmentDueAt)}`
                                  : ""}
                              </p>
                            </td>
                            <td>
                              <Adherence value={student.adherencePct} />
                            </td>
                            <td className="!pr-4">
                              <div className="flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-xs"
                                  onClick={() => setOpenStudentId(student.studentId)}
                                >
                                  Ficha
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-outline btn-xs"
                                  onClick={() => setPlanStudent(student)}
                                  aria-label={`Atualizar plano de ${student.name}`}
                                  title="Atualizar plano"
                                >
                                  Plano
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-outline btn-xs"
                                  onClick={() => setAssessmentStudent(student)}
                                  aria-label={`Registrar avaliação de ${student.name}`}
                                  title="Registrar avaliação"
                                >
                                  Avaliação
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Mobile */}
              <ul
                className={cn(
                  "card mt-3 divide-y divide-ink-100 overflow-hidden md:hidden",
                  loading && "opacity-60",
                )}
              >
                {visible.map((student) => {
                  const plan = PLAN_META[student.planStatus];
                  const assessment = ASSESSMENT_META[student.assessmentStatus];
                  return (
                    <li key={student.studentId} className="p-4">
                      <button
                        type="button"
                        onClick={() => setOpenStudentId(student.studentId)}
                        className="w-full text-left"
                        aria-label={`Abrir ficha de ${student.name}`}
                      >
                        <p className="truncate text-[13px] font-semibold text-ink-900">
                          {student.name}
                        </p>
                        <p className="mt-0.5 truncate font-mono text-[9px] uppercase tracking-[0.05em] text-ink-500">
                          {student.unitName} · {student.planName} ·{" "}
                          {student.instructor ?? "sem professor"}
                        </p>
                      </button>

                      <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-3">
                        <div className="min-w-0">
                          <p className="font-mono text-[8.5px] uppercase tracking-[0.1em] text-ink-500">
                            Plano
                          </p>
                          <div className="mt-1">
                            <Pill tone={plan.tone}>{plan.label}</Pill>
                          </div>
                          <p className="mt-1 text-[10px] leading-snug text-ink-500">
                            {student.planUpdatedAt
                              ? `atualizado ${relativeTime(student.planUpdatedAt)}`
                              : "sem atualização"}
                          </p>
                        </div>
                        <div className="min-w-0">
                          <p className="font-mono text-[8.5px] uppercase tracking-[0.1em] text-ink-500">
                            Avaliação
                          </p>
                          <div className="mt-1">
                            <Pill tone={assessment.tone}>{assessment.label}</Pill>
                          </div>
                          <p className="mt-1 text-[10px] leading-snug text-ink-500">
                            {student.lastAssessmentAt
                              ? `última ${formatDateShort(student.lastAssessmentAt)}`
                              : "nunca avaliado"}
                          </p>
                        </div>
                        <div>
                          <p className="font-mono text-[8.5px] uppercase tracking-[0.1em] text-ink-500">
                            Aderência
                          </p>
                          <div className="mt-1.5">
                            <Adherence value={student.adherencePct} />
                          </div>
                        </div>
                        <div>
                          <p className="font-mono text-[8.5px] uppercase tracking-[0.1em] text-ink-500">
                            Próxima revisão
                          </p>
                          <p className="mt-1 text-[11px] text-ink-700">
                            {student.nextReviewAt
                              ? formatDateShort(student.nextReviewAt)
                              : "não marcada"}
                          </p>
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          className="btn btn-outline btn-xs"
                          onClick={() => setOpenStudentId(student.studentId)}
                        >
                          Abrir ficha
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline btn-xs"
                          onClick={() => setPlanStudent(student)}
                        >
                          Atualizar plano
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary btn-xs"
                          onClick={() => setAssessmentStudent(student)}
                        >
                          Registrar avaliação
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </>
      ) : null}

      {openStudentId ? (
        <StudentDrawer
          key={openStudentId}
          studentId={openStudentId}
          onClose={() => setOpenStudentId(null)}
          onActionRegistered={() => reload()}
        />
      ) : null}

      {planStudent ? (
        <PlanModal
          key={`plan-${planStudent.studentId}`}
          student={planStudent}
          instructors={instructorOptions}
          onClose={() => setPlanStudent(null)}
          onSaved={() => {
            setPlanStudent(null);
            reload();
          }}
        />
      ) : null}

      {assessmentStudent ? (
        <AssessmentModal
          key={`assessment-${assessmentStudent.studentId}`}
          student={assessmentStudent}
          onClose={() => setAssessmentStudent(null)}
          onSaved={() => {
            setAssessmentStudent(null);
            reload();
          }}
        />
      ) : null}
    </div>
  );
}

function Adherence({ value }: { value: number | null }) {
  if (value === null) {
    return <span className="text-[11.5px] text-ink-400">—</span>;
  }
  const low = value < 60;
  const width = Math.min(100, Math.max(0, value));
  return (
    <div className="flex items-center gap-2">
      <span
        className={cn(
          "text-[11.5px] tabular-nums",
          low ? "font-semibold text-danger-700" : "text-ink-700",
        )}
      >
        {formatPct(value, 0)}
      </span>
      <span className="h-1 w-12 overflow-hidden rounded-full bg-ink-100" aria-hidden="true">
        <span
          className={cn("block h-full rounded-full", low ? "bg-danger-500" : "bg-brand-500")}
          style={{ width: `${width}%` }}
        />
      </span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Modal base                                                          */
/* ------------------------------------------------------------------ */

interface ModalShellProps {
  eyebrow: string;
  title: string;
  subtitle?: ReactNode;
  busy: boolean;
  onClose: () => void;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
  children: ReactNode;
  footer: ReactNode;
}

function ModalShell({
  eyebrow,
  title,
  subtitle,
  busy,
  onClose,
  onSubmit,
  children,
  footer,
}: ModalShellProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const busyRef = useRef(busy);
  busyRef.current = busy;

  useEffect(() => {
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !busyRef.current) {
        event.stopPropagation();
        onCloseRef.current();
      }
      if (event.key === "Tab" && panelRef.current) {
        const focusable = panelRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])',
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, []);

  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4">
      <div
        className="animate-fade absolute inset-0 bg-ink-950/45"
        onClick={() => {
          if (!busy) onClose();
        }}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="training-modal-title"
        className="animate-rise relative flex max-h-[calc(100vh-2rem)] w-full max-w-[540px] flex-col overflow-hidden rounded-card border border-ink-100 bg-[#FFFDF8] shadow-pop"
      >
        <div className="flex items-start justify-between gap-4 border-b border-ink-100 p-5 pb-4">
          <div className="min-w-0">
            <p className="font-mono text-[8.5px] uppercase tracking-[0.16em] text-beam-700">
              {eyebrow}
            </p>
            <h2
              id="training-modal-title"
              className="mt-1.5 font-display text-[23px] font-medium leading-none text-ink-900"
            >
              {title}
            </h2>
            {subtitle ? (
              <p className="mt-1.5 text-[12px] leading-relaxed text-ink-500">{subtitle}</p>
            ) : null}
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-md p-1 text-ink-500 transition-colors hover:bg-ink-50 hover:text-ink-700"
            aria-label="Fechar formulário"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-ink-100 bg-ink-50/60 px-5 py-3.5">
            {footer}
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}

interface TrainingModalProps {
  student: TrainingStudent;
  onClose: () => void;
  onSaved: () => void;
}

function PlanModal({
  student,
  instructors,
  onClose,
  onSaved,
}: TrainingModalProps & { instructors: string[] }) {
  const toast = useToast();
  const [instructor, setInstructor] = useState(student.instructor ?? "");
  const [status, setStatus] = useState<"active" | "stale">(
    student.planStatus === "stale" ? "stale" : "active",
  );
  const [sessions, setSessions] = useState(
    student.prescribedSessionsPerWeek === null
      ? ""
      : String(student.prescribedSessionsPerWeek),
  );
  const [nextReview, setNextReview] = useState(
    toDateInput(student.nextReviewAt) || daysFromTodayISO(90),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    const parsedSessions = sessions.trim() === "" ? null : Number(sessions);
    if (
      parsedSessions !== null &&
      (!Number.isFinite(parsedSessions) || parsedSessions < 0 || parsedSessions > 14)
    ) {
      setError("Informe de 0 a 14 sessões por semana.");
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await upsertTrainingPlan(student.studentId, {
        instructor: instructor.trim() || undefined,
        status,
        prescribedSessionsPerWeek:
          parsedSessions === null ? null : Math.round(parsedSessions),
        nextReviewAt: nextReview || null,
      });
      toast.push(`Plano de ${student.name} atualizado.`, "success");
      onSaved();
    } catch (cause) {
      const message = errorMessage(cause);
      setError(message);
      toast.push(message, "error");
      setBusy(false);
    }
  }

  return (
    <ModalShell
      eyebrow="Treino · plano"
      title="Atualizar plano"
      subtitle={`${student.name} · ${student.unitName}`}
      busy={busy}
      onClose={onClose}
      onSubmit={handleSubmit}
      footer={
        <>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            disabled={busy}
          >
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
            {busy ? <LoaderCircle size={13} className="animate-spin" aria-hidden="true" /> : null}
            {busy ? "Salvando…" : "Salvar plano"}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <label htmlFor="plan-instructor" className="label">
            Professor responsável
          </label>
          <input
            id="plan-instructor"
            list="plan-instructors"
            value={instructor}
            onChange={(event) => setInstructor(event.target.value)}
            className="field"
            placeholder="Ex.: Carla"
            autoComplete="off"
          />
          <datalist id="plan-instructors">
            {instructors.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="plan-status" className="label">
              Situação do plano
            </label>
            <select
              id="plan-status"
              value={status}
              onChange={(event) => setStatus(event.target.value as "active" | "stale")}
              className="field"
            >
              <option value="active">Ativo</option>
              <option value="stale">Desatualizado</option>
            </select>
          </div>
          <div>
            <label htmlFor="plan-sessions" className="label">
              Sessões por semana
            </label>
            <input
              id="plan-sessions"
              type="number"
              min={0}
              max={14}
              step={1}
              inputMode="numeric"
              value={sessions}
              onChange={(event) => setSessions(event.target.value)}
              className="field tabular-nums"
              placeholder="Ex.: 3"
            />
          </div>
        </div>

        <div>
          <label htmlFor="plan-next-review" className="label">
            Próxima revisão
          </label>
          <input
            id="plan-next-review"
            type="date"
            value={nextReview}
            onChange={(event) => setNextReview(event.target.value)}
            className="field"
          />
          <p className="mt-1.5 text-[10.5px] leading-relaxed text-ink-500">
            Datas vazias deixam a revisão sem agendamento. O plano não prescreve exercícios nem
            guarda dados de saúde.
          </p>
        </div>

        {error ? (
          <p className="flex items-start gap-1.5 text-[11.5px] text-danger-700" role="alert">
            <CircleAlert size={13} className="mt-px shrink-0" aria-hidden="true" />
            {error}
          </p>
        ) : null}
      </div>
    </ModalShell>
  );
}

function AssessmentModal({ student, onClose, onSaved }: TrainingModalProps) {
  const toast = useToast();
  const [date, setDate] = useState(todayISO());
  const [type, setType] = useState("periodic");
  const [professional, setProfessional] = useState(student.instructor ?? "");
  const [nextDue, setNextDue] = useState(daysFromTodayISO(120));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!date) {
      setError("Informe a data da avaliação.");
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await createAssessment({
        studentId: student.studentId,
        date,
        type,
        professional: professional.trim() || null,
        nextDueAt: nextDue || null,
      });
      toast.push(`Avaliação de ${student.name} registrada.`, "success");
      onSaved();
    } catch (cause) {
      const message = errorMessage(cause);
      setError(message);
      toast.push(message, "error");
      setBusy(false);
    }
  }

  return (
    <ModalShell
      eyebrow="Reavaliação · registro"
      title="Registrar avaliação"
      subtitle={`${student.name} · ${student.unitName}`}
      busy={busy}
      onClose={onClose}
      onSubmit={handleSubmit}
      footer={
        <>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            disabled={busy}
          >
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
            {busy ? <LoaderCircle size={13} className="animate-spin" aria-hidden="true" /> : null}
            {busy ? "Registrando…" : "Registrar avaliação"}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="assessment-date" className="label">
              Data da avaliação
            </label>
            <input
              id="assessment-date"
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              className="field"
              required
            />
          </div>
          <div>
            <label htmlFor="assessment-type" className="label">
              Tipo
            </label>
            <select
              id="assessment-type"
              value={type}
              onChange={(event) => setType(event.target.value)}
              className="field"
            >
              {ASSESSMENT_TYPES.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="assessment-professional" className="label">
            Profissional
          </label>
          <input
            id="assessment-professional"
            value={professional}
            onChange={(event) => setProfessional(event.target.value)}
            className="field"
            placeholder="Quem realizou a avaliação"
            autoComplete="off"
          />
        </div>

        <div>
          <label htmlFor="assessment-next-due" className="label">
            Próxima avaliação
          </label>
          <input
            id="assessment-next-due"
            type="date"
            value={nextDue}
            onChange={(event) => setNextDue(event.target.value)}
            className="field"
          />
          <p className="mt-1.5 text-[10.5px] leading-relaxed text-ink-500">
            Se ficar em branco, o servidor calcula 120 dias após a data da avaliação.
          </p>
        </div>

        <div className="flex items-start gap-2 border border-ink-100 bg-ink-50 px-3.5 py-3">
          <UserRoundCheck size={14} className="mt-px shrink-0 text-brand-600" aria-hidden="true" />
          <p className="text-[10.5px] leading-relaxed text-ink-600">
            O registro guarda data, tipo e responsável. Nenhum resultado, medida ou dado de saúde
            é armazenado.
          </p>
        </div>

        {error ? (
          <p className="flex items-start gap-1.5 text-[11.5px] text-danger-700" role="alert">
            <CircleAlert size={13} className="mt-px shrink-0" aria-hidden="true" />
            {error}
          </p>
        ) : null}
      </div>
    </ModalShell>
  );
}
