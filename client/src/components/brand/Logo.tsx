import { cx } from "@/lib/format";
import { LIPS_PATHS, LIPS_SHINE, WORDMARK_DOT, WORDMARK_RING, WORDMARK_SIZE, WORDMARK_STROKE, WORDMARK_STROKES } from "./wordmark";

/** The two lip shapes on their own. Also used as the small brand mark. */
export function Lips({ fill = "#E8257D" }: { fill?: string }) {
  return (
    <g stroke="none" fill={fill}>
      {LIPS_PATHS.map((d) => <path key={d} d={d} />)}
      <path d={LIPS_SHINE} fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" opacity="0.55" />
    </g>
  );
}

/**
 * The Sima wordmark, drawn by hand as one SVG so it looks the same everywhere.
 * The "m" is a pair of lips: the name carries a kiss in the middle.
 * Its size follows the font size of whatever it sits in.
 */
export function Logo({ className, tone = "ink", tagline = true }: { className?: string; tone?: "ink" | "light"; tagline?: boolean }) {
  const pink = tone === "light" ? "#FF8FBE" : "#E8257D";
  return (
    <span className={cx("inline-flex select-none flex-col items-center leading-none", tone === "light" ? "text-milk" : "text-ink", className)}>
      <svg viewBox={`0 0 ${WORDMARK_SIZE.width} ${WORDMARK_SIZE.height}`} className="h-[1em] w-auto overflow-visible" fill="none" stroke="currentColor" strokeWidth={WORDMARK_STROKE} strokeLinecap="round" strokeLinejoin="round" role="img" aria-label="Sima Beauty">
        {WORDMARK_STROKES.map((d) => <path key={d} d={d} />)}
        <circle cx={WORDMARK_DOT.cx} cy={WORDMARK_DOT.cy} r={WORDMARK_DOT.r} fill={pink} stroke="none" />
        <Lips fill={pink} />
        <circle cx={WORDMARK_RING.cx} cy={WORDMARK_RING.cy} r={WORDMARK_RING.r} />
      </svg>
      {tagline && <span className="mt-[0.22em] pl-[0.55em] font-sans text-[0.2em] font-semibold tracking-[0.55em] opacity-70">BEAUTY</span>}
    </span>
  );
}
