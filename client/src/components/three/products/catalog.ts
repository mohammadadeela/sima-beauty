import type { ArtKind } from "@shared/types";
import { Color, Group, Mesh, MeshPhysicalMaterial, type Material } from "three";
import { cylinder, lathe, roundRectShape, slab } from "../geometry";
import { champagne, lacquer, powder, withAO, withRelief } from "../materials";
import { buildCompact, COMPACT } from "./compact";
import { buildLipstick } from "./lipstick";
import { buildMascara, MASC } from "./mascara";
import { printFlat, printLabel } from "./print";

/**
 * Every product type as a still model, used to render the pictures shown for
 * products that have no photo yet (script/render-art.mjs). Parts listed in
 * `tint` take the colour of the product's shade in the browser.
 */
export interface Still {
  root: Group;
  tint: Mesh[];
  /** camera direction (radians) and how much of the picture height to fill */
  az: number;
  el: number;
  fill?: number;
}

const DEG = Math.PI / 180;
const WHITE = "#FFFFFF";

/** Coloured liquid or cream seen through a glossy bottle wall. */
const filled = () => withAO(new MeshPhysicalMaterial({ color: new Color(WHITE), roughness: 0.18, metalness: 0, specularIntensity: 0.7, clearcoat: 1, clearcoatRoughness: 0.03 }));
const plum = () => lacquer("#2D0F24");
const INK = "#2D0F24";
const mesh = (g: Parameters<typeof lathe>[0] | ReturnType<typeof lathe>, m: Material) => new Mesh(Array.isArray(g) ? lathe(g, { segments: 128 }) : g, m);

export const STILLS: Record<ArtKind, () => Still> = {
  lipstick: () => {
    const l = buildLipstick(WHITE);
    l.setExtension(1);
    l.body.rotation.y = -96 * DEG;
    const root = new Group().add(l.body);
    root.rotation.z = -4 * DEG;
    return { root, tint: [l.bullet], az: 0, el: 9 * DEG, fill: 0.9 };
  },

  gloss: () => {
    const body = mesh([{ r: 0, y: 0 }, { r: 0.68, y: 0, round: 0.25 }, { r: 0.68, y: 6.3, round: 0.32 }, { r: 0.44, y: 6.7, round: 0.08 }, { r: 0.44, y: 6.9 }, { r: 0, y: 6.9 }], filled());
    const root = new Group().add(
      body,
      mesh(cylinder(0.47, 6.85, 7.25, 0.02), champagne("polished")),
      mesh(lathe([{ r: 0, y: 7.25 }, { r: 0.6, y: 7.25, round: 0.03 }, { r: 0.6, y: 11.2, round: 0.2 }, { r: 0, y: 11.2 }], { segments: 224, flutes: { count: 24, depth: 0.025, from: 7.5, to: 11.0, fade: 0.15 } }), plum()),
      // the name printed up the tube, as on a real gloss
      printLabel({ radius: 0.695, y0: 1.0, y1: 5.6, center: 0, arc: 1.7, run: "along", size: 2.3, ink: INK }),
    );
    return { root, tint: [body], az: 0, el: 6 * DEG, fill: 0.9 };
  },

  liner: () => {
    const lead = mesh([{ r: 0, y: -1.55 }, { r: 0.065, y: -1.4, round: 0.03 }, { r: 0.075, y: -1.2 }, { r: 0, y: -1.2 }], filled());
    const top = mesh([{ r: 0, y: 11 }, { r: 0.215, y: 11, round: 0.01 }, { r: 0.215, y: 11.35, round: 0.12 }, { r: 0, y: 11.4 }], filled());
    const root = new Group().add(
      lead, top,
      mesh([{ r: 0, y: -1.25 }, { r: 0.075, y: -1.25 }, { r: 0.2, y: 0, round: 0.02 }, { r: 0, y: 0 }], withAO(new MeshPhysicalMaterial({ color: new Color("#D9B48A"), roughness: 0.75 }))),
      mesh(cylinder(0.216, 0, 0.3, 0.01), champagne("satin")),
      mesh(cylinder(0.21, 0.3, 11, 0.01), plum()),
    );
    root.rotation.z = -42 * DEG;
    return { root, tint: [lead, top], az: 0, el: 6 * DEG, fill: 0.8 };
  },

  mascara: () => {
    const m = buildMascara();
    // the wand stands beside the tube, leaning away from it, brush clear of the tube
    m.wand.position.set(2.6, MASC.shoulder + 2.4, 0.3);
    m.wand.rotation.z = -10 * DEG;
    m.setOpening(-100);
    const root = new Group().add(m.tube, m.wand);
    root.rotation.y = 18 * DEG;
    return { root, tint: [m.tube.children[0] as Mesh], az: 0, el: 6 * DEG, fill: 0.9 };
  },

  palette: () => {
    const nudes = ["#F3D9C4", "#E7B4A6", "#C98B7B", "#EBD3A6", "", "#A34A5E", "#8A5346", "#6E1238", "#3F2B22"];
    const root = new Group();
    root.add(new Mesh(slab(roundRectShape(9.4, 9.4, 1.5), 0.8, 0.2), plum()));
    root.add(new Mesh(slab(roundRectShape(8.6, 8.6, 1.1), 0.84, 0.05), champagne("satin")));
    const tint: Mesh[] = [];
    nudes.forEach((hex, i) => {
      const pan = new Mesh(slab(roundRectShape(2.35, 2.35, 0.5), 0.3, 0.06), powder(hex || WHITE));
      pan.position.set(((i % 3) - 1) * 2.65, 0.62, (Math.floor(i / 3) - 1) * 2.65);
      root.add(pan);
      if (!hex) tint.push(pan);
    });
    root.rotation.y = 8 * DEG;
    return { root, tint, az: 0, el: 52 * DEG, fill: 0.9 };
  },

  foundation: () => {
    const body = new Mesh(slab(roundRectShape(3.3, 2.3, 0.7), 6.2, 0.45), filled());
    const root = new Group().add(
      body,
      mesh(cylinder(0.6, 6.15, 6.35, 0.03), filled()),
      mesh(cylinder(0.66, 6.3, 6.85, 0.02), champagne("polished")),
      mesh(cylinder(0.74, 6.85, 9.4, 0.12), plum()),
    );
    const label = printFlat({ width: 1.86, height: 2.6, size: 1.5, logoAt: 0.42, ink: INK,
      lines: [{ text: "FOUNDATION", at: -0.42, height: 0.1, spacing: 0.34 }, { text: "SKIN TINT", at: -0.68, height: 0.075, spacing: 0.4 }],
      rules: [{ at: -0.16, width: 0.5 }] });
    label.position.set(0, 3.5, 1.152);
    root.add(label);
    root.rotation.y = 28 * DEG;
    return { root, tint: [body], az: 0, el: 8 * DEG, fill: 0.9 };
  },

  compact: () => {
    const c = buildCompact([WHITE], { mirrorSize: 0, multisample: 0, env: () => null, single: true });
    // a plain silvered mirror reflects the studio well enough for a still picture
    c.mirror.visible = false;
    const mirror = new Mesh(lathe([{ r: 0, y: 0 }, { r: COMPACT.mirrorR, y: 0 }], { segments: 128 }), withAO(new MeshPhysicalMaterial({ color: new Color(0.9, 0.92, 0.93), metalness: 1, roughness: 0.02 })));
    mirror.position.y = -0.014;   // a flat disc facing down out of the lid
    c.mirror.parent!.add(mirror);
    c.lid.rotation.x = -100 * DEG;
    c.root.rotation.y = -10 * DEG;
    return { root: new Group().add(c.root), tint: c.wedges, az: 0, el: 26 * DEG, fill: 0.96 };
  },

  polish: () => {
    const body = new Mesh(slab(roundRectShape(3.1, 3.1, 1.0), 3.3, 0.6), filled());
    const root = new Group().add(
      body,
      mesh(cylinder(0.55, 3.25, 3.65, 0.03), champagne("polished")),
      mesh(lathe([{ r: 0, y: 3.65 }, { r: 0.62, y: 3.65, round: 0.03 }, { r: 0.55, y: 8.4, round: 0.16 }, { r: 0, y: 8.4 }], { segments: 128 }), plum()),
    );
    const label = printFlat({ width: 1.1, height: 1.4, size: 1.0, logoAt: 0.12, ink: "foil", rules: [{ at: -0.3, width: 0.36 }] });
    label.position.set(0, 1.7, 1.552);
    root.add(label);
    root.rotation.y = 32 * DEG;
    return { root, tint: [body], az: 0, el: 8 * DEG, fill: 0.9 };
  },

  perfume: () => {
    // a flat glass flacon of tinted perfume, a gold collar and a tall fluted gold cap
    const body = new Mesh(slab(roundRectShape(4.8, 2.3, 0.55), 4.6, 0.42), filled());
    const cap = mesh(lathe([{ r: 0, y: 5.25 }, { r: 1.02, y: 5.25, round: 0.06 }, { r: 1.02, y: 7.9, round: 0.32 }, { r: 0, y: 7.95 }], { segments: 224, flutes: { count: 28, depth: 0.03, from: 5.45, to: 7.6, fade: 0.12 } }), champagne("polished"));
    const neck = mesh(cylinder(0.5, 4.55, 4.95, 0.03), filled());
    const root = new Group().add(body, neck, mesh(cylinder(0.78, 4.9, 5.25, 0.05), champagne("satin")), cap);
    // a gold-foil label, like a parfum flacon: wordmark, a fine rule, the name
    const label = printFlat({ width: 3.5, height: 3.4, size: 2.4, logoAt: 0.5, ink: "foil",
      lines: [{ text: "EAU DE PARFUM", at: -0.62, height: 0.15, spacing: 0.5 }],
      rules: [{ at: -0.28, width: 0.8 }] });
    label.position.set(0, 2.3, 1.153);
    root.add(label);
    root.rotation.y = 24 * DEG;
    return { root, tint: [body, neck], az: 0, el: 9 * DEG, fill: 0.88 };
  },

  lotion: () => {
    // a soft round bottle of body lotion with a pump: tinted body, gold collar, plum pump
    const body = mesh([{ r: 0, y: 0 }, { r: 1.38, y: 0, round: 0.35 }, { r: 1.42, y: 5.4, round: 0.9 }, { r: 0.62, y: 6.35, round: 0.2 }, { r: 0.6, y: 6.6 }, { r: 0, y: 6.6 }], filled());
    const head = new Mesh(slab(roundRectShape(1.9, 0.62, 0.28), 0.5, 0.18), plum());
    head.position.set(0.45, 8.15, 0);
    const nozzle = new Mesh(slab(roundRectShape(1.0, 0.24, 0.1), 0.24, 0.08), plum());
    nozzle.position.set(1.65, 8.28, 0);
    const root = new Group().add(
      body,
      mesh(cylinder(0.7, 6.5, 7.05, 0.06), champagne("polished")),
      mesh(cylinder(0.2, 7.0, 8.2, 0.02), plum()),
      head, nozzle,
      printLabel({ radius: 1.432, y0: 1.6, y1: 4.7, center: 28 * DEG, arc: 1.7, run: "around", size: 1.75, logoAt: 0.35, ink: "foil",
        lines: [{ text: "BODY LOTION", at: -0.55, height: 0.13, spacing: 0.45 }] }),
    );
    root.rotation.y = -28 * DEG;
    return { root, tint: [body], az: 0, el: 8 * DEG, fill: 0.9 };
  },

  brush: () => {
    const hair = withRelief(withAO(new MeshPhysicalMaterial({ color: new Color(WHITE), roughness: 0.62, sheen: 0.8, sheenRoughness: 0.5, sheenColor: new Color(1, 1, 1) })), {
      base: [{ k: [60, 1.2, 60], slope: 0.25 }, { k: [120, 3, 120], slope: 0.12 }],
    });
    const head = mesh([{ r: 0, y: 7.9 }, { r: 0.4, y: 7.9 }, { r: 0.82, y: 9.6, round: 0.6 }, { r: 0.86, y: 10.6, round: 0.5 }, { r: 0.5, y: 12.0, round: 0.4 }, { r: 0, y: 12.45 }], hair);
    const root = new Group().add(
      head,
      mesh(lathe([{ r: 0.3, y: 6.0 }, { r: 0.33, y: 6.0, round: 0.02 }, { r: 0.42, y: 8.2, round: 0.04 }, { r: 0.36, y: 8.25 }], { segments: 256, flutes: { count: 40, depth: 0.012, from: 6.15, to: 6.6, fade: 0.05, sharp: 3 } }), champagne("polished")),
      mesh([{ r: 0, y: 0 }, { r: 0.15, y: 0, round: 0.1 }, { r: 0.31, y: 6.05 }, { r: 0, y: 6.05 }], plum()),
    );
    root.rotation.z = -38 * DEG;
    return { root, tint: [head], az: 0, el: 6 * DEG, fill: 0.84 };
  },
};

/**
 * Set every tinted part to a flat colour: white for the base picture, black for
 * the shine picture (which then holds only true reflections). Sheen is a
 * colour effect, not a reflection, so it is left out of both; otherwise the
 * browser's tint would come out washed-out.
 */
export function paintTint(still: Still, mode: "base" | "shine") {
  for (const m of still.tint) {
    const mat = m.material as MeshPhysicalMaterial;
    const c = mode === "base" ? new Color(1, 1, 1) : new Color(0, 0, 0);
    mat.color.copy(c);
    if (mat.emissive) mat.emissive.copy(c).multiplyScalar(mat.userData.glow ?? 0);
    mat.sheen = 0;
  }
}
