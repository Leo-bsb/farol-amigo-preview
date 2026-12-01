import { useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import type { ModuleId, SessionResponse } from "@shared/contracts";
import { modulesForPlan } from "@shared/modules";
import {
  Dumbbell,
  ListChecks,
  LogOut,
  MailOpen,
  Map,
  MapPin,
  MessageCircle,
  Radar,
  RotateCcw,
  Search,
  Settings2,
  Users,
  Wallet,
} from "lucide-react";
import { Brand, BrandMark } from "@/components/Brand";
import { cn } from "@/lib/cn";
import { formatDayMonth, formatWeekdayShort } from "@/lib/format";

interface AppShellProps {
  session: SessionResponse;
  onSignOut: () => void;
}

const GROUPS = [
  {
    label: "Operação",
    items: [
      { to: "/app", end: true, label: "Hoje", icon: ListChecks },
      { to: "/app/problemas", end: false, label: "Antecipação", icon: Radar },
      { to: "/app/alunos", end: false, label: "Alunos", icon: Users },
      { to: "/app/abordagem", end: false, label: "Abordagem", icon: MessageCircle },
      { to: "/app/treino", end: false, label: "Treino", icon: Dumbbell, module: "training" as ModuleId },
      { to: "/app/financeiro", end: false, label: "Financeiro", icon: Wallet, module: "receivables" as ModuleId },
    ],
  },
  {
    label: "Análise",
    items: [
      { to: "/app/mapa", end: false, label: "Mapa de evasão", icon: Map },
      { to: "/app/recuperacao", end: false, label: "Recuperação", icon: RotateCcw },
    ],
  },
  {
    label: "Conta",
    items: [{ to: "/app/ajustes", end: false, label: "Ajustes", icon: Settings2 }],
  },
];

export function AppShell({ session, onSignOut }: AppShellProps) {
  const { org } = session;
  const navigate = useNavigate();
  const location = useLocation();
  const [term, setTerm] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const enabledModules = new Set(org.modules ?? modulesForPlan(org.plan));
  const visibleGroups = GROUPS.map((group) => ({
    ...group,
    items: group.items.filter(
      (item) => !("module" in item) || enabledModules.has(item.module as ModuleId),
    ),
  })).filter((group) => group.items.length > 0);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) {
        return;
      }
      event.preventDefault();
      searchRef.current?.focus();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  function submitSearch(event: React.FormEvent) {
    event.preventDefault();
    const value = term.trim();
    navigate(value ? `/app/alunos?busca=${encodeURIComponent(value)}` : "/app/alunos");
  }

  return (
    <div className="min-h-screen bg-ink-50">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[248px] flex-col border-r border-white/[0.06] bg-ink-900 lg:flex">
        <div className="flex h-[76px] shrink-0 items-center border-b border-white/[0.07] px-5">
          <Brand tone="bone" size="sm" />
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-5" aria-label="Navegação principal">
          {visibleGroups.map((group) => (
            <div key={group.label} className="mb-6 last:mb-0">
              <p className="px-3 pb-2 font-mono text-[9px] uppercase tracking-[0.18em] text-ink-400">
                {group.label}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      className={({ isActive }) => cn("nav-link", isActive && "nav-link-active")}
                    >
                      <Icon size={14} strokeWidth={1.8} aria-hidden="true" />
                      <span className="truncate">{item.label}</span>
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="shrink-0 border-t border-white/[0.07] p-3">
          <div className="border border-white/10 bg-[#FFFDF8]/[0.05] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-[8.5px] uppercase tracking-[0.16em] text-ink-400">
                <MailOpen size={10} aria-hidden="true" />
                Próximo e-mail
              </span>
              <span className="h-1 w-1 rounded-full bg-beam-500" aria-hidden="true" />
            </div>
            <p className="mt-2 font-display text-[19px] font-medium leading-none text-ink-50">
              Segunda, 7h
            </p>
            <p className="mt-2 text-[10.5px] leading-relaxed text-ink-400">
              A fila de ligação chega pronta para a equipe.
            </p>
          </div>

          <div className="mt-3 flex items-center gap-2 px-1">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center border border-white/12 bg-white/[0.06] font-mono text-[9px] font-medium text-ink-100">
              {org.name
                .split(/\s+/)
                .slice(0, 2)
                .map((part) => part[0])
                .join("")
                .toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[11px] font-medium text-ink-100">{org.name}</p>
              <p className="truncate font-mono text-[8.5px] uppercase tracking-[0.1em] text-ink-400">
                {org.segmentLabel} · {org.city}
              </p>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="rounded p-1.5 text-ink-400 transition-colors hover:bg-white/10 hover:text-white"
              aria-label="Sair da demonstração"
              title="Sair"
            >
              <LogOut size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
      </aside>

      <div className="min-w-0 lg:pl-[248px]">
        <header className="sticky top-0 z-30 border-b border-ink-100 bg-[#FFFDF8]">
          <div className="mx-auto flex h-16 w-full max-w-[1160px] items-center justify-between gap-4 px-5 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <span className="lg:hidden">
                <BrandMark />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="truncate text-[14px] font-semibold tracking-[-0.01em] text-ink-900">
                    {org.name}
                  </span>
                  <span className="hidden border border-ink-200 px-1.5 py-px font-mono text-[8.5px] uppercase tracking-[0.1em] text-ink-500 sm:inline">
                    {org.plan}
                  </span>
                </div>
                <p className="mt-0.5 flex items-center gap-1 truncate font-mono text-[9.5px] uppercase tracking-[0.1em] text-ink-500">
                  <MapPin size={9} className="shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    <span className="hidden sm:inline">
                      {org.city} · {org.units} {org.units === 1 ? "unidade" : "unidades"} ·{" "}
                    </span>
                    <span className="sm:hidden">{org.city} · </span>
                    {new Intl.NumberFormat("pt-BR").format(org.students)} alunos
                  </span>
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-3">
              <span className="hidden font-mono text-[9.5px] uppercase tracking-[0.1em] text-ink-500 xl:inline">
                {formatWeekdayShort(new Date())}, {formatDayMonth(new Date())}
              </span>
              <span className="hidden h-4 w-px bg-ink-100 xl:inline-block" aria-hidden="true" />
              <form
                onSubmit={submitSearch}
                className="relative w-8 overflow-hidden transition-[width] duration-200 focus-within:w-44 sm:w-56"
                role="search"
              >
                <Search
                  size={13}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-400"
                  aria-hidden="true"
                />
                <input
                  ref={searchRef}
                  value={term}
                  onChange={(event) => setTerm(event.target.value)}
                  className="field h-8 w-44 pl-8 pr-8 text-[11.5px] sm:w-56"
                  placeholder="Buscar aluno"
                  aria-label="Buscar aluno por nome, e-mail ou telefone"
                />
                <kbd className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 sm:inline-flex">
                  /
                </kbd>
              </form>
              <button
                type="button"
                onClick={onSignOut}
                className="shrink-0 rounded p-1.5 text-ink-400 transition-colors hover:bg-ink-50 hover:text-ink-700 lg:hidden"
                aria-label="Sair da demonstração"
              >
                <LogOut size={15} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="flex gap-1 overflow-x-auto border-t border-ink-100 px-4 py-2 lg:hidden">
            {visibleGroups.flatMap((group) => group.items).map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cn(
                      "inline-flex h-7 shrink-0 items-center gap-1.5 px-2 font-mono text-[9.5px] uppercase tracking-[0.08em]",
                      isActive
                        ? "bg-ink-900 text-ink-50"
                        : "text-ink-500 hover:bg-ink-50 hover:text-ink-800",
                    )
                  }
                >
                  <Icon size={11} aria-hidden="true" />
                  {item.label}
                </NavLink>
              );
            })}
          </div>
        </header>

        <main
          key={location.pathname}
          className="animate-fade mx-auto w-full max-w-[1160px] px-5 py-6 lg:px-8 lg:py-8"
        >
          <Outlet />
        </main>
      </div>
    </div>
  );
}
