import { useEffect, useRef, useState, type RefObject } from "react";
import { cx } from "@/lib/format";

/**
 * Under a sideways-scrolling row of products: a slim track whose pink thumb
 * shows how much of the row is in view and where the shopper is in it, so it is
 * plain that there is more to swipe to. On a phone the row also gives one small
 * nudge the first time it comes into view, the way a hand would show it moves.
 * Shows nothing when everything already fits.
 *
 * The thumb follows the finger exactly: it is moved straight on the screen, once
 * per frame, with a GPU transform and no easing, never through React state (a
 * re-render on every scroll event is what made it lag behind on phones).
 */
export function RowBar({ row, dark, className }: { row: RefObject<HTMLElement | null>; dark?: boolean; className?: string }) {
  const thumb = useRef<HTMLDivElement>(null);
  const [show, setShow] = useState(false);

  useEffect(() => {
    const el = row.current;
    if (!el) return;
    let frame = 0;
    const paint = () => {
      frame = 0;
      const max = el.scrollWidth - el.clientWidth;
      const scrollable = max > 8;
      setShow((s) => (s === scrollable ? s : scrollable)); // only when it changes
      const t = thumb.current;
      if (!t || !scrollable) return;
      const w = Math.min(1, el.clientWidth / el.scrollWidth);
      const p = Math.min(1, Math.max(0, el.scrollLeft / max));
      t.style.width = `${w * 100}%`;
      // translateX in % of the thumb's own width: travel the free part of the track
      t.style.transform = `translate3d(${((p * (1 - w)) / w) * 100}%, 0, 0)`;
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(paint); };
    paint();
    el.addEventListener("scroll", onScroll, { passive: true });
    const ro = new ResizeObserver(onScroll);
    ro.observe(el);
    const mo = new MutationObserver(onScroll);
    mo.observe(el, { childList: true });

    let hinted = false;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting || hinted) return;
      hinted = true;
      io.disconnect();
      const touch = window.matchMedia?.("(hover: none)").matches;
      if (!touch || el.scrollWidth - el.clientWidth < 8 || el.scrollLeft > 0) return;
      setTimeout(() => el.animate?.(
        [{ transform: "translateX(0)" }, { transform: "translateX(-44px)" }, { transform: "translateX(0)" }],
        { duration: 1100, easing: "cubic-bezier(.4,0,.2,1)" },
      ), 450);
    }, { threshold: 0.55 });
    io.observe(el);

    return () => {
      if (frame) cancelAnimationFrame(frame);
      el.removeEventListener("scroll", onScroll);
      ro.disconnect(); mo.disconnect(); io.disconnect();
    };
  }, [row]);

  // the thumb is painted again as soon as it appears
  useEffect(() => { if (show) row.current?.dispatchEvent(new Event("scroll")); }, [show, row]);

  if (!show) return null;
  return (
    <div className={cx("mx-auto mt-4 h-[3px] w-28 overflow-hidden rounded-full sm:mt-5 sm:w-44", dark ? "bg-milk/20" : "bg-ink/10", className)} aria-hidden>
      <div ref={thumb} className="h-full rounded-full bg-pink will-change-transform" />
    </div>
  );
}
