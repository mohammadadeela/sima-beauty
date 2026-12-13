import { useCallback, useRef } from "react";
import { useProductScene } from "@/components/three/useProductScene";
import type { ShadeCompactProps } from "@/components/three/scenes/shadeCompact";
import { cx } from "@/lib/format";

export interface CompactShade { id: string; name: string; hex: string }

// three.js and the scene load only when this section is on the page
const load = () => import("@/components/three/scenes/shadeCompact").then((m) => m.createShadeCompact);

/**
 * A real 3D powder compact (see three/scenes/shadeCompact.ts). It opens when it
 * scrolls into view, the mirror reflects the powder below it, and each wedge
 * of pressed powder can be tapped to choose a colour.
 */
export function Compact({ shades, active, onPick }: { shades: CompactShade[]; active: string; onPick: (id: string) => void }) {
  const labelRef = useRef<HTMLDivElement>(null);
  const current = shades.find((s) => s.id === active) || shades[0];
  // keep the shade name glued to the middle of the mirror
  const onLabel = useCallback((x: number, y: number, opacity: number) => {
    const el = labelRef.current;
    if (!el) return;
    el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
    el.style.opacity = String(opacity);
  }, []);
  const { ref, status } = useProductScene<ShadeCompactProps>(load, { shades, active, onPick, onLabel });
  const failed = status === "failed";

  return (
    <div className="mx-auto w-full max-w-[420px] select-none">
    <div className="relative aspect-[10/11] w-full">
      {!failed && <div ref={ref} className="absolute inset-0" role="img" aria-label="Powder compact with colour wedges" />}
      {!failed && (
        <div ref={labelRef} className="pointer-events-none absolute left-0 top-0 text-center opacity-0" aria-hidden>
          <p key={current.id} className="animate-pop font-display text-[1.7rem] font-semibold italic leading-none text-ink sm:text-[2.1rem]">{current.name}</p>
        </div>
      )}
    </div>
      {/* The same choice as plain buttons: for keyboards, screen readers, and devices without 3D. */}
      <div className="mt-1 flex flex-wrap justify-center gap-2.5">
        {shades.map((s) => (
          <button key={s.id} onClick={() => onPick(s.id)} aria-label={`${s.name} shades`} aria-pressed={s.id === active} title={s.name}
            className={cx("rounded-full border-2 transition-transform hover:scale-110", failed ? "h-14 w-14" : "h-7 w-7", s.id === active ? "scale-110 border-white" : "border-white/30")} style={{ background: s.hex }} />
        ))}
      </div>
    </div>
  );
}
