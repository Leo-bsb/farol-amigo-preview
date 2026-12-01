import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { Navigate, Route, Routes, useNavigate } from "react-router-dom";
import type { SessionResponse } from "@shared/contracts";
import { AppShell } from "@/components/AppShell";
import { Landing } from "@/pages/Landing";
import { useToast } from "@/lib/hooks";
import { AUTH_EVENT, clearSession, loadSession } from "@/lib/session";

// O app pesa (Recharts + tabelas). Landing carrega leve; o resto entra por rota.
const SignIn = lazy(() => import("@/pages/SignIn").then((module) => ({ default: module.SignIn })));
const Today = lazy(() => import("@/pages/Today").then((module) => ({ default: module.Today })));
const Students = lazy(() =>
  import("@/pages/Students").then((module) => ({ default: module.Students })),
);
const Outreach = lazy(() =>
  import("@/pages/Outreach").then((module) => ({ default: module.Outreach })),
);
const Problems = lazy(() =>
  import("@/pages/Problems").then((module) => ({ default: module.Problems })),
);
const Training = lazy(() =>
  import("@/pages/Training").then((module) => ({ default: module.Training })),
);
const Finance = lazy(() =>
  import("@/pages/Finance").then((module) => ({ default: module.Finance })),
);
const MapPage = lazy(() =>
  import("@/pages/MapPage").then((module) => ({ default: module.MapPage })),
);
const Recovery = lazy(() =>
  import("@/pages/Recovery").then((module) => ({ default: module.Recovery })),
);
const Settings = lazy(() =>
  import("@/pages/Settings").then((module) => ({ default: module.Settings })),
);

function PageFallback() {
  return (
    <div className="space-y-4" aria-busy="true">
      <div className="skeleton h-8 w-56" />
      <div className="skeleton h-4 w-80" />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="skeleton h-24 w-full" />
        ))}
      </div>
      <div className="skeleton h-64 w-full" />
    </div>
  );
}

function Page({ children }: { children: ReactNode }) {
  return <Suspense fallback={<PageFallback />}>{children}</Suspense>;
}

export default function App() {
  const [session, setSession] = useState<SessionResponse | null>(() => loadSession());
  const navigate = useNavigate();
  const toast = useToast();

  useEffect(() => {
    function onUnauthorized() {
      clearSession();
      setSession(null);
      toast.push("Sua sessão expirou. Escolha uma demonstração para entrar de novo.", "error");
    }
    window.addEventListener(AUTH_EVENT, onUnauthorized);
    return () => window.removeEventListener(AUTH_EVENT, onUnauthorized);
  }, [toast]);

  function handleSignOut() {
    clearSession();
    setSession(null);
    toast.push("Sessão encerrada.", "info");
    navigate("/entrar", { replace: true });
  }

  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route
        path="/entrar"
        element={
          <Page>
            <SignIn session={session} onSignedIn={(next) => setSession(next)} />
          </Page>
        }
      />
      <Route
        path="/app"
        element={
          session ? (
            <AppShell session={session} onSignOut={handleSignOut} />
          ) : (
            <Navigate to="/entrar" replace />
          )
        }
      >
        <Route
          index
          element={
            <Page>
              <Today />
            </Page>
          }
        />
        <Route
          path="alunos"
          element={
            <Page>
              <Students />
            </Page>
          }
        />
        <Route
          path="abordagem"
          element={
            <Page>
              <Outreach />
            </Page>
          }
        />
        <Route
          path="problemas"
          element={
            <Page>
              <Problems />
            </Page>
          }
        />
        <Route
          path="treino"
          element={
            <Page>
              <Training />
            </Page>
          }
        />
        <Route
          path="financeiro"
          element={
            <Page>
              <Finance />
            </Page>
          }
        />
        <Route
          path="mapa"
          element={
            <Page>
              <MapPage />
            </Page>
          }
        />
        <Route
          path="recuperacao"
          element={
            <Page>
              <Recovery />
            </Page>
          }
        />
        <Route
          path="ajustes"
          element={
            <Page>
              <Settings />
            </Page>
          }
        />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
