/**
 * Marca Farol Amigo — símbolo (torre + lanterna + feixes) e wordmark.
 * Identidade definida em docs/BRAND.md (v2). Não alterar sem passar pela marca.
 */

type Tone = "ink" | "bone";

const BODY: Record<Tone, string> = { ink: "#101B1D", bone: "#F7F3EA" };
const CORE: Record<Tone, string> = { ink: "#F7F3EA", bone: "#101B1D" };
const BEAM = "#E5A63C";

interface BrandMarkProps {
  className?: string;
  tone?: Tone;
  /** Pulso lento do feixe (só na landing). */
  animated?: boolean;
}

export function BrandMark({ className = "h-8 w-8", tone = "ink", animated = false }: BrandMarkProps) {
  const body = BODY[tone];
  const core = CORE[tone];

  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true" role="presentation">
      <path
        d="M30.6 12.4 L45 6.2 V19 Z"
        fill={BEAM}
        opacity="0.9"
        className={animated ? "animate-beam" : undefined}
      />
      <path d="M17.4 12.4 L3 6.2 V19 Z" fill={BEAM} opacity="0.3" />
      <rect x="13" y="41.4" width="22" height="2.8" rx="1.4" fill={body} />
      <path d="M17.4 41 L20.7 16.2 H27.3 L30.6 41 Z" fill={body} />
      <path d="M19.2 9.6 L24 4.2 L28.8 9.6 Z" fill={body} />
      <rect x="19.6" y="9.8" width="8.8" height="6.2" rx="1.4" fill={body} />
      <rect x="22.4" y="11.4" width="3.2" height="3" rx="0.8" fill={core} />
      <path d="M22.6 20.4 H25.4 L25.9 25.5 H22.1 Z" fill={core} opacity="0.9" />
    </svg>
  );
}

interface BrandProps {
  className?: string;
  tone?: Tone;
  showTagline?: boolean;
  animated?: boolean;
  size?: "sm" | "md" | "lg";
}

const MARK_SIZE = { sm: "h-7 w-7", md: "h-9 w-9", lg: "h-11 w-11" };
const WORD_SIZE = { sm: "text-[15px]", md: "text-[18px]", lg: "text-[22px]" };

export function Brand({
  className = "",
  tone = "ink",
  showTagline = true,
  animated = false,
  size = "md",
}: BrandProps) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <BrandMark className={MARK_SIZE[size]} tone={tone} animated={animated} />
      <span className="flex flex-col leading-none">
        <span
          className={`font-display font-semibold tracking-[-0.025em] ${WORD_SIZE[size]} ${
            tone === "ink" ? "text-ink-900" : "text-ink-50"
          }`}
        >
          Farol <span className="italic">Amigo</span>
        </span>
        {showTagline && (
          <span
            className={`mt-1.5 font-mono text-[8.5px] uppercase tracking-[0.2em] ${
              tone === "ink" ? "text-ink-400" : "text-ink-300/70"
            }`}
          >
            quem ligar hoje
          </span>
        )}
      </span>
    </span>
  );
}
