import { cx } from "@/lib/format";
import { LIPS_PATHS, LIPS_SHINE } from "./wordmark";

/** The two lip shapes on their own (the favicon mark). */
export function Lips({ fill = "#E8257D" }: { fill?: string }) {
  return (
    <g stroke="none" fill={fill}>
      {LIPS_PATHS.map((d) => <path key={d} d={d} />)}
      <path d={LIPS_SHINE} fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" opacity="0.55" />
    </g>
  );
}

/**
 * The Sima Beauty logo: the mascara is the "i", the lips are the "m".
 * "ink" is the original colours for light backgrounds; "light" has white letters
 * and a white brush for dark or pink backgrounds. Its size follows the font size
 * of whatever it sits in, like the old wordmark did.
 */
export function Logo({ className, tone = "ink", tagline = true }: { className?: string; tone?: "ink" | "light"; tagline?: boolean }) {
  const file = `/brand/logo${tagline ? "" : "-mark"}${tone === "light" ? "-light" : ""}.webp`;
  return (
    <span className={cx("inline-flex select-none items-center leading-none", className)}>
      <img
        src={file} alt="Sima Beauty" draggable={false}
        width={720} height={tagline ? 361 : 287}
        className={cx("w-auto max-w-none", tagline ? "h-[1.45em]" : "h-[1.15em]")}
      />
    </span>
  );
}
