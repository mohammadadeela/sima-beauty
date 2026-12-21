import { ProductArt } from "@/components/brand/ProductArt";
import type { HeroLipstickProps } from "./scenes/heroLipstick";
import { useProductScene } from "./useProductScene";

// three.js and the scene load only when the hero appears
const load = () => import("./scenes/heroLipstick").then((m) => m.createHeroLipstick);

/**
 * The hero lipstick, rendered live in 3D (see scenes/heroLipstick.ts).
 *  - plays its reveal when it first comes into view: the cap comes off, the bullet rises
 *  - drag to turn it; it settles back to its best angle
 *  - changing `color` repaints the wax and the light around it
 * Shows a still picture if the device can't do WebGL.
 */
export function Lipstick3D({ color, className }: { color: string; className?: string }) {
  const { ref, status } = useProductScene<HeroLipstickProps>(load, { color });
  if (status === "failed") return <div className={className}><ProductArt kind="lipstick" color={color} className="mx-auto h-full animate-floaty" /></div>;
  // the still picture shows straight away and fades out under the live one once it is drawn,
  // so the hero is never empty while three.js loads
  return (
    <div ref={ref} className={className} role="img" aria-label="3D lipstick. Drag to turn it.">
      <ProductArt
        kind="lipstick"
        color={color}
        className={`!absolute inset-0 m-auto h-[78%] transition-opacity duration-700 ${status === "ready" ? "opacity-0" : "opacity-100"}`}
      />
    </div>
  );
}
