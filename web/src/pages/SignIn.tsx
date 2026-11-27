import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { OrgSummary, SessionResponse } from "@shared/contracts";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Dumbbell,
  Languages,
  LoaderCircle,
  MapPin,
  ShieldCheck,
  TriangleAlert,
  Users,
} from "lucide-react";
import { Brand, BrandMark } from "@/components/Brand";
import { Skeleton } from "@/components/Skeleton";
import { errorMessage, listOrgs, signIn } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useAsync, usePageTitle } from "@/lib/hooks";
import { formatNumber } from "@/lib/format";
import { loadSession, saveSession } from "@/lib/session";

interface SignInProps {
  session: SessionResponse | null;
  onSignedIn: (session: SessionResponse) => void;
}

const COORDINATES = "25°25'S · 49°16'W";

export function SignIn({ session, onSignedIn }: SignInProps) {
  usePageTitle("Entrar na demonstração");
  const navigate = useNavigate();
  const orgs = useAsync(() => listOrgs(), []);
  const [busyOrg, setBusyOrg] = useState<string | null>(null);
  const [failedOrg, setFailedOrg] = useState<string | null>(null);
  const [signInError, setSignInError] = useState<string | null>(null);

  const activeSession = session ?? loadSession();

  async function enter(orgId: string) {
    setBusyOrg(orgId);
    setFailedOrg(orgId);
    setSignInError(null);
    try {
      const result = await signIn(orgId);
      saveSession(result);
      onSignedIn(result);
      navigate("/app", { replace: true });
    } catch (cause) {
      setSignInError(errorMessage(cause));
      setBusyOrg(null);
    }
  }

  return (
    <div className="chart-grid relative min-h-screen overflow-hidden bg-ink-900 text-ink-50">
      <div
        className="pointer-events-none absolute right-0 top-24 h-[560px] w-[720px] bg-[radial-gradient(ellipse_at_70%_40%,rgba(229,166,60,0.18),transparent_68%)]"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -left-40 bottom-0 h-[420px] w-[520px] bg-[radial-gradient(ellipse_at_30%_70%,rgba(31,98,86,0.35),transparent_70%)]"
        aria-hidden="true"
      />

      <header className="relative z-10 mx-auto flex h-20 max-w-[1120px] items-center justify-between px-5 lg:px-8">
        <Link to="/" aria-label="Farol Amigo — página inicial">
          <Brand tone="bone" size="md" />
        </Link>
        {activeSession ? (
          <Link
            to="/app"
            className="hidden items-center gap-2 border border-ink-50/20 px-3 py-2 font-mono text-[9px] uppercase tracking-[0.1em] text-ink-200 transition-colors hover:border-ink-50/40 hover:bg-white/[0.04] hover:text-ink-50 sm:inline-flex"
          >
            Entrar como {activeSession.org.name}
            <ArrowRight size={12} aria-hidden="true" />
          </Link>
        ) : (
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.1em] text-ink-300 transition-colors hover:text-ink-50"
          >
            <ArrowLeft size={12} aria-hidden="true" />
            Voltar ao site
          </Link>
        )}
      </header>

      <main className="relative z-10 mx-auto flex min-h-[calc(100vh-5rem)] w-full max-w-[1120px] flex-col justify-center px-5 pb-12 pt-4 lg:px-8 lg:pt-6">
        <div className="animate-rise">
          <div className="grid gap-10 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-8">
              <p className="flex items-center gap-2 font-mono text-[9.5px] uppercase tracking-[0.2em] text-beam-300">
                <span className="h-1.5 w-1.5 rounded-full bg-beam-500" aria-hidden="true" />
                Demonstração · {COORDINATES}
              </p>
              <h1 className="mt-5 font-display text-[42px] font-medium leading-[0.98] tracking-[-0.025em] sm:text-[52px]">
                Entre na <em className="italic text-beam-200">demonstração.</em>
              </h1>
              <p className="mt-5 max-w-[520px] text-[13px] leading-relaxed text-ink-300">
                Escolha uma operação fictícia para abrir a fila de hoje. Nenhum cadastro, nenhuma
                senha: a sessão vale só neste navegador.
              </p>
            </div>

            <div className="hidden justify-self-end lg:col-span-4 lg:block">
              <BrandMark className="h-24 w-24 opacity-80" tone="bone" animated />
              <p className="mt-2 font-mono text-[8.5px] uppercase leading-relaxed tracking-[0.16em] text-ink-400">
                luz acesa
                <br />
                segunda, 07:00
              </p>
            </div>
          </div>

          {activeSession ? (
            <div className="mt-7 flex flex-wrap items-center gap-3 border border-beam-400/30 bg-beam-500/[0.08] px-3.5 py-3 text-[12px] text-beam-100">
              <span>
                Sessão ativa: <strong className="font-semibold">{activeSession.org.name}</strong>
              </span>
              <Link
                to="/app"
                className="inline-flex items-center gap-1 font-semibold text-ink-50 underline decoration-beam-300/60 underline-offset-4 hover:decoration-beam-200"
              >
                Entrar como {activeSession.org.name}
                <ArrowRight size={12} aria-hidden="true" />
              </Link>
            </div>
          ) : null}
        </div>

        {orgs.loading && !orgs.data ? (
          <div className="mt-10 grid gap-4 md:grid-cols-2" aria-label="Carregando demonstrações">
            {[0, 1].map((index) => (
              <div key={index} className="border border-ink-100 bg-[#FFFDF8] p-5">
                <div className="flex items-center justify-between">
                  <Skeleton className="h-9 w-9" />
                  <Skeleton className="h-4 w-24" />
                </div>
                <Skeleton className="mt-5 h-5 w-44" />
                <Skeleton className="mt-2 h-3 w-36" />
                <Skeleton className="mt-5 h-3 w-full" />
                <Skeleton className="mt-2 h-3 w-4/5" />
                <div className="mt-6 flex items-center justify-between border-t border-ink-100 pt-4">
                  <Skeleton className="h-3 w-24" />
                  <Skeleton className="h-3 w-16" />
                </div>
              </div>
            ))}
          </div>
        ) : orgs.error && !orgs.data ? (
          <div className="mt-10 border border-ink-100 bg-[#FFFDF8] p-6 text-ink-900">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center border border-danger-500/25 bg-danger-50 text-danger-700">
                <TriangleAlert size={17} aria-hidden="true" />
              </span>
              <div>
                <h2 className="font-display text-[20px] font-medium">
                  Não foi possível carregar as demonstrações
                </h2>
                <p className="mt-1 text-[12.5px] leading-relaxed text-ink-500">{orgs.error}</p>
                <p className="mt-1 text-[11.5px] leading-relaxed text-ink-500">
                  A API precisa estar no ar em{" "}
                  <code className="font-mono text-[11px]">localhost:3333</code>.
                </p>
                <button type="button" className="btn btn-primary btn-sm mt-3" onClick={orgs.reload}>
                  Tentar de novo
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-10 grid gap-4 md:grid-cols-2">
            {(orgs.data ?? []).map((org) => (
              <OrgCard
                key={org.id}
                org={org}
                busy={busyOrg === org.id}
                disabled={busyOrg !== null}
                onSelect={() => void enter(org.id)}
              />
            ))}
            {orgs.data && orgs.data.length === 0 ? (
              <div className="col-span-full border border-ink-50/15 bg-white/[0.03] p-6 text-[13px] text-ink-300">
                Nenhuma organização de demonstração disponível. Rode o seed do projeto e tente de
                novo.
              </div>
            ) : null}
          </div>
        )}

        {signInError ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border border-danger-500/30 bg-danger-500/10 px-3.5 py-2.5">
            <p className="flex items-start gap-2 text-[12px] text-danger-50">
              <TriangleAlert size={14} className="mt-px shrink-0" aria-hidden="true" />
              {signInError}
            </p>
            {failedOrg ? (
              <button
                type="button"
                onClick={() => void enter(failedOrg)}
                className="text-[11.5px] font-semibold text-ink-50 underline decoration-ink-50/40 underline-offset-4 hover:decoration-ink-50"
              >
                Tentar de novo
              </button>
            ) : null}
          </div>
        ) : null}

        <div className="mt-10 flex flex-col items-start justify-between gap-3 border-t border-ink-50/10 pt-5 font-mono text-[9px] uppercase tracking-[0.12em] text-ink-400 sm:flex-row sm:items-center">
          <p>Ambiente de demonstração. Nenhum dado real é usado.</p>
          <Link to="/" className="transition-colors hover:text-ink-200">
            Ver a página do produto
          </Link>
        </div>
      </main>
    </div>
  );
}

interface OrgCardProps {
  org: OrgSummary;
  busy: boolean;
  disabled: boolean;
  onSelect: () => void;
}

function OrgCard({ org, busy, disabled, onSelect }: OrgCardProps) {
  const Icon = org.segment === "academia" ? Dumbbell : Languages;

  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={disabled}
      aria-busy={busy}
      className={cn(
        "group flex flex-col border border-ink-100 bg-[#FFFDF8] p-5 text-left text-ink-900 shadow-card transition-colors duration-150",
        "hover:border-brand-300 hover:bg-[#fffefa]",
        "disabled:cursor-wait disabled:opacity-70",
        busy && "border-brand-500 ring-1 ring-brand-200",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <span className="flex h-9 w-9 items-center justify-center border border-brand-100 bg-brand-50 text-brand-700">
          <Icon size={16} aria-hidden="true" />
        </span>
        <span className="inline-flex items-center gap-1 border border-dashed border-ink-300 px-2 py-[2px] font-mono text-[8.5px] uppercase tracking-[0.1em] text-ink-500">
          <ShieldCheck size={9} aria-hidden="true" />
          dados fictícios
        </span>
      </div>

      <h2 className="mt-5 font-display text-[25px] font-medium leading-none tracking-[-0.02em]">
        {org.name}
      </h2>
      <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[9px] uppercase tracking-[0.08em] text-ink-500">
        <span>{org.segmentLabel}</span>
        <span className="text-ink-300" aria-hidden="true">
          ·
        </span>
        <span className="inline-flex items-center gap-1">
          <MapPin size={9} aria-hidden="true" />
          {org.city}
        </span>
      </p>

      <p className="mt-3 min-h-[36px] text-[12px] leading-relaxed text-ink-600">{org.tagline}</p>

      <div className="mt-4 flex items-center gap-4 border-t border-ink-100 pt-3.5 font-mono text-[9px] uppercase tracking-[0.08em] text-ink-500">
        <span className="inline-flex items-center gap-1.5">
          <Users size={11} className="text-ink-500" aria-hidden="true" />
          <strong className="font-medium text-ink-800 tabular-nums">
            {formatNumber(org.students)}
          </strong>
          alunos
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Building2 size={11} className="text-ink-500" aria-hidden="true" />
          <strong className="font-medium text-ink-800 tabular-nums">{org.units}</strong>
          {org.units === 1 ? "unidade" : "unidades"}
        </span>
        <span className="ml-auto border border-ink-200 bg-ink-50 px-1.5 py-[1px] text-[8px] text-ink-500">
          {org.plan}
        </span>
      </div>

      <div className="mt-3 flex items-center justify-between">
        <span className="font-mono text-[8.5px] uppercase tracking-[0.08em] text-ink-500">
          entrar sem senha
        </span>
        <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-brand-700">
          {busy ? (
            <>
              <LoaderCircle size={13} className="animate-spin" aria-hidden="true" />
              Entrando…
            </>
          ) : (
            <>
              Abrir demonstração
              <ArrowRight
                size={13}
                className="transition-transform group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </>
          )}
        </span>
      </div>
    </button>
  );
}
