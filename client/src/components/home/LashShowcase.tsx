import { Link } from "wouter";
import { ArrowRight } from "lucide-react";
import type { Settings } from "@shared/types";
import { ProductArt } from "@/components/brand/ProductArt";
import { useProductScene } from "@/components/three/useProductScene";

// three.js and the scene load only when this banner is on the page
const load = () => import("@/components/three/scenes/lashMascara").then((m) => m.createLashMascara);
const NO_PROPS = {};

/**
 * A close-up mascara, rendered live in 3D (see three/scenes/lashMascara.ts).
 * As the shopper scrolls, the cap unscrews and the wand is drawn out of the
 * tube; scrolling back up plays it in reverse.
 */
export function LashShowcase({ settings }: { settings: Settings }) {
  const { ref, status } = useProductScene(load, NO_PROPS);

  return (
    <section className="wrap">
      <div className="relative grid overflow-hidden rounded-blob bg-gradient-to-br from-[#FFC2DA] via-blush to-[#FFE3EE] md:grid-cols-[0.85fr_1.3fr]">
        <div className="relative z-10 p-6 sm:p-9 md:py-12">
          <h2 className="text-[2.4rem] font-semibold italic leading-[0.95] sm:text-[3.4rem]">{settings.lashTitle}</h2>
          <p className="mt-3 max-w-xs text-[16px] text-ink-soft" dir="auto">{settings.lashText}</p>
          <Link href={settings.lashLink || "/shop"} className="btn-ink mt-5">{settings.lashCta}<ArrowRight size={18} /></Link>
        </div>
        <div className="relative -mt-4 h-[300px] sm:mt-0 sm:h-[300px] md:h-auto md:min-h-[300px]">
          {status === "failed"
            ? <ProductArt kind="mascara" className="absolute inset-0 m-auto h-[90%]" />
            : <div ref={ref} className="absolute inset-0" role="img" aria-label="Mascara: the cap unscrews and the brush slides out as you scroll" />}
        </div>
      </div>
    </section>
  );
}
