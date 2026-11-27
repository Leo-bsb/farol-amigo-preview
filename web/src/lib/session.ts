import type { SessionResponse } from "@shared/contracts";

const STORAGE_KEY = "farol.session.v1";

/** Evento global disparado quando a API responde 401. */
export const AUTH_EVENT = "farol:unauthorized";

export function loadSession(): SessionResponse | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SessionResponse> | null;
    if (!parsed || typeof parsed.token !== "string" || !parsed.org || typeof parsed.org.id !== "string") {
      return null;
    }
    return parsed as SessionResponse;
  } catch {
    return null;
  }
}

export function saveSession(session: SessionResponse): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Modo privado / storage indisponível: a sessão vale só para esta aba.
  }
}

export function clearSession(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // nada a fazer
  }
}

export function getToken(): string | null {
  return loadSession()?.token ?? null;
}

export function notifyUnauthorized(): void {
  window.dispatchEvent(new Event(AUTH_EVENT));
}
