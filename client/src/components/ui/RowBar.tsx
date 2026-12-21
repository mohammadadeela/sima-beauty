import { useEffect, useState, type RefObject } from "react";
import { cx } from "@/lib/format";

/**
 * Under a sideways-scrolling row of products: a slim track whose pink thumb
 * shows how much of the row is in view and where the shopper is in it, so it is
 * plain that there is more to swipe to. On a phone the row also gives one small
 * nudge the first time it comes into view, the way a hand would show it moves.
 * Shows nothing when everything already fits.
 */
export function RowBar({ row, dark, className }: { row: RefObject<HTMLElement | null>; dark?: boolean; className?: string }) {
  const [s, setS] = useState({ show: false, w: 1, x: 0 });

  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const update = () => {
      const max = el.scrollWidth - el.clientWidth;
      const w = Math.min(1, el.clientWidth / Math.max(1, el.scrollWidth));
      setS({ show: max > 8, w, x: max > 0 ? (el.scrollLeft / max) * (1 - w) : 0 });
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(el);
    const mo = new MutationObserver(update);
    mo.observe(el, { childList: true, subtree: false });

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

    return () => { el.removeEventListener("scroll", update); ro.disconnect(); mo.disconnect(); io.disconnect(); };
  }, [row]);

  if (!s.show) return null;
  return (
    <div className={cx("mx-auto mt-4 h-[3px] w-28 overflow-hidden rounded-full sm:mt-5 sm:w-44", dark ? "bg-milk/20" : "bg-ink/10", className)} aria-hidden>
      <div className="h-full rounded-full bg-pink transition-[margin-left] duration-150 ease-out" style={{ width: `${s.w * 100}%`, marginLeft: `${s.x * 100}%` }} />
    </div>
  );
}
