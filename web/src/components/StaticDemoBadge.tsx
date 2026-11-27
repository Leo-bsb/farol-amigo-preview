export function StaticDemoBadge() {
  if (import.meta.env.VITE_STATIC_DEMO !== "1") return null;

  return (
    <div className="pointer-events-none fixed bottom-3 left-3 z-[95] max-w-[calc(100vw-1.5rem)] border border-ink-200 bg-[#FFFDF8]/95 px-2.5 py-1.5 font-mono text-[8.5px] uppercase leading-relaxed tracking-[0.08em] text-ink-600 shadow-card backdrop-blur">
      Prévia estática · dados fictícios · ações não persistem
    </div>
  );
}
