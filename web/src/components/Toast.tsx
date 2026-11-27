import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CircleAlert, CircleCheck, Info, X } from "lucide-react";
import { ToastContext, type ToastItem, type ToastTone } from "@/lib/hooks";
import { cn } from "@/lib/cn";

const TONE: Record<ToastTone, { icon: ReactNode; bar: string; text: string }> = {
  success: {
    icon: <CircleCheck size={16} aria-hidden="true" />,
    bar: "bg-ok-500",
    text: "text-ok-700",
  },
  error: {
    icon: <CircleAlert size={16} aria-hidden="true" />,
    bar: "bg-danger-500",
    text: "text-danger-700",
  },
  info: {
    icon: <Info size={16} aria-hidden="true" />,
    bar: "bg-brand-600",
    text: "text-brand-700",
  },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(0);
  const timers = useRef(new Map<number, number>());

  const dismiss = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timers.current.delete(id);
    }
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const push = useCallback(
    (message: string, tone: ToastTone = "info") => {
      nextId.current += 1;
      const id = nextId.current;
      setToasts((current) => [...current.slice(-2), { id, message, tone }]);
      const timer = window.setTimeout(() => dismiss(id), 3800);
      timers.current.set(id, timer);
    },
    [dismiss],
  );

  useEffect(() => {
    const registered = timers.current;
    return () => {
      registered.forEach((timer) => window.clearTimeout(timer));
      registered.clear();
    };
  }, []);

  const api = useMemo(() => ({ push }), [push]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        className="pointer-events-none fixed bottom-5 right-5 z-[100] flex w-[330px] max-w-[calc(100vw-2.5rem)] flex-col gap-2"
        aria-live="polite"
        aria-atomic="false"
      >
        {toasts.map((toast) => {
          const tone = TONE[toast.tone];
          return (
            <div
              key={toast.id}
              role="status"
              className="animate-rise pointer-events-auto relative flex items-start gap-2.5 border border-ink-100 bg-[#FFFDF8] p-3.5 pl-4 shadow-card"
            >
              <span
                className={cn("absolute bottom-0 left-0 top-0 w-[3px]", tone.bar)}
                aria-hidden="true"
              />
              <span className={cn("mt-px shrink-0", tone.text)}>{tone.icon}</span>
              <p className="flex-1 pt-0.5 text-[12.5px] leading-relaxed text-ink-800">
                {toast.message}
              </p>
              <button
                type="button"
                onClick={() => dismiss(toast.id)}
                className="mt-0.5 rounded p-0.5 text-ink-400 transition-colors hover:text-ink-700"
                aria-label="Fechar aviso"
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
