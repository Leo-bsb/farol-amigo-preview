import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { QueueItem, RiskBand } from "@shared/contracts";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  Search,
  TriangleAlert,
  Users,
  X,
} from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { RiskBadge } from "@/components/RiskBadge";
import { SegmentedControl } from "@/components/SegmentedControl";
import { Skeleton } from "@/components/Skeleton";
import { StudentDrawer } from "@/components/StudentDrawer";
import { getSettings, listStudents } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useAsync, useDebounce, usePageTitle } from "@/lib/hooks";
import {
  formatBRL,
  formatNumber,
  formatDateShort,
  relativeDay,
  relativeTime,
  RISK_COLOR,
} from "@/lib/format";

const PAGE_SIZE = 25;

type BandFilter = RiskBand | "all";

export function Students() {
  usePageTitle("Alunos");
  const [params, setParams] = useSearchParams();
  const buscaParam = params.get("busca") ?? "";
  const drawerId = params.get("aluno");

  const [search, setSearch] = useState(buscaParam);
  const debouncedSearch = useDebounce(search, 300);
  const [band, setBand] = useState<BandFilter>("all");
  const [unitId, setUnitId] = useState("all");
  const [page, setPage] = useState(1);

  const settings = useAsync(() => getSettings(), []);

  useEffect(() => {
    setSearch(params.get("busca") ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buscaParam]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, band, unitId]);

  const students = useAsync(
    () =>
      listStudents({
        search: debouncedSearch.trim() || undefined,
        band: band === "all" ? undefined : band,
        unitId: unitId === "all" ? undefined : unitId,
        page,
        pageSize: PAGE_SIZE,
      }),
    [debouncedSearch, band, unitId, page],
  );

  const data = students.data;
  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = data?.page ?? page;
  const from = total === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const to = Math.min(total, from + items.length - 1);

  function openStudent(id: string) {
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      next.set("aluno", id);
      return next;
    });
  }

  function closeStudent() {
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        next.delete("aluno");
        return next;
      },
      { replace: true },
    );
  }

  function clearFilters() {
    setSearch("");
    setBand("all");
    setUnitId("all");
    setPage(1);
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        next.delete("busca");
        next.delete("aluno");
        return next;
      },
      { replace: true },
    );
  }

  const units = settings.data?.units ?? [];
  const hasFilters = search.trim().length > 0 || band !== "all" || unitId !== "all";

  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="Operação · base completa"
        title="Alunos"
        subtitle={
          data
            ? `${formatNumber(settings.data?.org.students ?? data.total)} alunos na base · ${
                settings.data?.lastSyncAt
                  ? `sincronizada ${relativeTime(settings.data.lastSyncAt)}`
                  : "base pronta para a próxima ligação"
              }`
            : "Base completa da organização"
        }
        actions={
          <Link to="/app/ajustes" className="btn btn-outline btn-sm">
            <FileSpreadsheet size={13} aria-hidden="true" />
            Importar CSV
          </Link>
        }
      />

      <section className="card mt-5 overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 px-4 py-3">
          <div className="relative w-full sm:w-60">
            <Search
              size={13}
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-500"
              aria-hidden="true"
            />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="field h-8 pl-8 pr-8 text-[11.5px]"
              placeholder="Nome, e-mail ou telefone"
              aria-label="Buscar alunos por nome, e-mail ou telefone"
            />
            {search ? (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-ink-500 hover:text-ink-700"
                aria-label="Limpar busca"
              >
                <X size={12} aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <SegmentedControl
            ariaLabel="Filtrar por faixa de risco"
            value={band}
            onChange={(value) => setBand(value as BandFilter)}
            options={[
              { value: "all", label: "Todos" },
              { value: "high", label: "Alto" },
              { value: "mid", label: "Médio" },
              { value: "low", label: "Baixo" },
            ]}
          />

          <div className="relative">
            <select
              value={unitId}
              onChange={(event) => setUnitId(event.target.value)}
              className="field h-8 w-40 appearance-none pr-7 text-[11.5px]"
              aria-label="Filtrar por unidade"
            >
              <option value="all">Todas as unidades</option>
              {units.map((unit) => (
                <option key={unit.id} value={unit.id}>
                  {unit.name}
                </option>
              ))}
            </select>
            <ChevronDown
              size={12}
              className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-500"
              aria-hidden="true"
            />
          </div>

          <span className="ml-auto font-mono text-[9px] uppercase tracking-[0.08em] text-ink-500 tabular-nums">
            {students.loading && !data
              ? "carregando…"
              : `${formatNumber(total)} ${total === 1 ? "resultado" : "resultados"}`}
          </span>
        </div>

        {students.error && !data ? (
          <EmptyState
            icon={<TriangleAlert size={18} aria-hidden="true" />}
            title="Não foi possível carregar os alunos"
            description={students.error}
            action={
              <button type="button" className="btn btn-primary btn-sm" onClick={students.reload}>
                Tentar de novo
              </button>
            }
          />
        ) : students.loading && !data ? (
          <div className="overflow-x-auto">
            <table className="table-farol min-w-[820px]">
              <thead>
                <tr>
                  <th className="!pl-4">Aluno</th>
                  <th>Plano</th>
                  <th>Turma</th>
                  <th>Última visita</th>
                  <th className="text-right">Score</th>
                  <th>Risco</th>
                  <th className="!pr-4 text-right">Valor em risco</th>
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: 8 }).map((_, index) => (
                  <tr key={index}>
                    <td className="!pl-4">
                      <div className="flex items-center gap-2.5">
                        <Skeleton className="h-7 w-7 rounded-full" />
                        <div className="space-y-1.5">
                          <Skeleton className="h-3 w-36" />
                          <Skeleton className="h-2.5 w-24" />
                        </div>
                      </div>
                    </td>
                    <td><Skeleton className="h-3 w-24" /></td>
                    <td><Skeleton className="h-3 w-20" /></td>
                    <td><Skeleton className="h-3 w-16" /></td>
                    <td><Skeleton className="ml-auto h-3 w-12" /></td>
                    <td><Skeleton className="h-4 w-14 rounded-full" /></td>
                    <td><Skeleton className="ml-auto h-3 w-16" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Users size={18} aria-hidden="true" />}
            title={hasFilters ? "Nenhum aluno com esses filtros" : "Nenhum aluno na base"}
            description={
              hasFilters
                ? "Tente outro nome, faixa de risco ou unidade. A busca cobre nome, e-mail e telefone."
                : "Importe o CSV do seu sistema para começar a montar a fila de ligação."
            }
            action={
              hasFilters ? (
                <button type="button" className="btn btn-outline btn-sm" onClick={clearFilters}>
                  Limpar filtros
                </button>
              ) : (
                <Link to="/app/ajustes" className="btn btn-primary btn-sm">
                  Importar CSV
                </Link>
              )
            }
          />
        ) : (
          <div className={cn("overflow-x-auto", students.loading && "opacity-60")}>
            <table className="table-farol min-w-[840px]">
              <thead>
                <tr>
                  <th className="!pl-4">Aluno</th>
                  <th>Plano</th>
                  <th>Turma</th>
                  <th>Última visita</th>
                  <th className="text-right">Score</th>
                  <th>Risco</th>
                  <th className="!pr-4 text-right">Valor em risco</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr
                    key={item.id}
                    tabIndex={0}
                    onClick={() => openStudent(item.id)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        openStudent(item.id);
                      }
                    }}
                    className="group cursor-pointer outline-offset-[-2px] transition-colors hover:bg-ink-50/60"
                    aria-label={`Abrir ficha de ${item.name}`}
                  >
                    <td className="!pl-4">
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[3px] border border-ink-200 bg-ink-50 font-mono text-[8.5px] font-medium text-ink-600">
                          {item.initials}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-[12.5px] font-medium text-ink-900 group-hover:text-brand-700">
                            {item.name}
                          </p>
                          <p className="truncate font-mono text-[9px] uppercase tracking-[0.05em] text-ink-500">
                            {item.unitName}
                            {item.className ? ` · ${item.className}` : ""}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td>
                      <p className="text-[11.5px] text-ink-800">{item.planName}</p>
                      <p className="text-[10px] text-ink-500 tabular-nums">
                        {formatBRL(item.planValueCents)}/mês
                      </p>
                    </td>
                    <td className="text-[11.5px] text-ink-600">{item.className ?? "—"}</td>
                    <td>
                      {item.lastVisitAt ? (
                        <>
                          <p className="text-[11.5px] text-ink-700">{relativeDay(item.lastVisitAt)}</p>
                          {relativeDay(item.lastVisitAt) !== formatDateShort(item.lastVisitAt) ? (
                            <p className="text-[10px] text-ink-500">
                              {formatDateShort(item.lastVisitAt)}
                            </p>
                          ) : null}
                        </>
                      ) : (
                        <>
                          <p className="text-[11.5px] text-ink-500">—</p>
                          <p className="text-[10px] text-ink-500">sem registro</p>
                        </>
                      )}
                    </td>
                    <td>
                      <div className="flex items-center justify-end gap-2">
                        <span className="text-[11.5px] font-medium text-ink-800 tabular-nums">
                          {formatNumber(item.riskScore)}
                        </span>
                        <span className="h-1 w-10 overflow-hidden rounded-full bg-ink-100">
                          <span
                            className="block h-full rounded-full"
                            style={{
                              width: `${item.riskScore}%`,
                              backgroundColor: RISK_COLOR[item.riskBand],
                            }}
                          />
                        </span>
                      </div>
                    </td>
                    <td>
                      <RiskBadge band={item.riskBand} />
                    </td>
                    <td className="!pr-4 text-right">
                      <span className="font-display text-[13px] font-medium text-beam-700 tabular-nums">
                        {formatBRL(item.valueAtRiskCents)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {data && items.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink-100 bg-ink-50/40 px-4 py-3">
            <p className="text-[10.5px] text-ink-500 tabular-nums">
              Mostrando <strong className="font-semibold text-ink-700">{formatNumber(from)}</strong>–
              <strong className="font-semibold text-ink-700">{formatNumber(to)}</strong> de{" "}
              <strong className="font-semibold text-ink-700">{formatNumber(total)}</strong>
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="btn btn-outline btn-xs"
                onClick={() => setPage((value) => Math.max(1, value - 1))}
                disabled={currentPage <= 1 || students.loading}
                aria-label="Página anterior"
              >
                <ChevronLeft size={12} aria-hidden="true" />
                Anterior
              </button>
              <span className="text-[10.5px] text-ink-500 tabular-nums">
                Página {formatNumber(currentPage)} de {formatNumber(totalPages)}
              </span>
              <button
                type="button"
                className="btn btn-outline btn-xs"
                onClick={() => setPage((value) => Math.min(totalPages, value + 1))}
                disabled={currentPage >= totalPages || students.loading}
                aria-label="Próxima página"
              >
                Próxima
                <ChevronRight size={12} aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : null}
      </section>

      {drawerId ? (
        <StudentDrawer
          key={drawerId}
          studentId={drawerId}
          onClose={closeStudent}
          onActionRegistered={(student: QueueItem) =>
            students.setData((current) =>
              current
                ? {
                    ...current,
                    items: current.items.map((item) =>
                      item.id === student.id ? { ...item, ...student } : item,
                    ),
                  }
                : current,
            )
          }
        />
      ) : null}
    </div>
  );
}
