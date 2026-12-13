import { Color, Group, Mesh, type MeshPhysicalMaterial } from "three";
import { bullet, lathe } from "../geometry";
import { champagne, lacquer, setShade, wax } from "../materials";

/**
 * A luxury twist-up lipstick, modelled at true size (1 unit = 10 mm).
 *
 *   cap ─────────── plum lacquer, slides over the upper casing
 *   bullet ──────── the wax, with its slanted, slightly domed face
 *   inner barrel ── the gold cup that carries the bullet up and down
 *   upper casing ── brushed champagne gold sleeve
 *   collar ──────── polished gold ring with a fine knurled band (you can see it turn)
 *   base ────────── plum lacquer body
 *
 * Closed it is a plum cylinder with a single gold band, 80 mm tall, Ø20 mm.
 */
export const LIP = {
  R: 1.0,
  collarTop: 4.55,
  sleeveTop: 6.85,
  capHeight: 3.35,
  /** where the bullet's base sits when fully down and fully up */
  bulletDown: 3.75,
  bulletUp: 5.6,
  bulletRadius: 0.57,
};

export interface Lipstick {
  /** turns as one when dragged: base, collar, casing, barrel and bullet */
  body: Group;
  /** the part you twist: base and collar */
  twist: Group;
  /** inner barrel + bullet, slides along the axis */
  rise: Group;
  cap: Group;
  bullet: Mesh;
  waxMat: MeshPhysicalMaterial;
  /** 0 = fully retracted, 1 = fully extended */
  setExtension(e: number): void;
  setShade(c: Color): void;
}

export function buildLipstick(shade: string): Lipstick {
  const plum = lacquer("#2D0F24");
  const gold = champagne("polished");
  const brushed = champagne("brushed");
  const waxMat = wax(shade);

  const body = new Group(), twist = new Group(), rise = new Group(), cap = new Group();
  body.add(twist, rise);

  // base: plum lacquer body with a softly rounded foot
  twist.add(new Mesh(lathe([
    { r: 0, y: 0, ao: 0.9 }, { r: 1.0, y: 0, round: 0.13, ao: 0.95 },
    { r: 1.0, y: 4.02, round: 0.012, ao: 0.82 }, { r: 0.72, y: 4.02, round: 0, ao: 0.6 }, { r: 0.72, y: 3.4, ao: 0.3 },
  ], { segments: 128 }), plum));

  // collar: polished champagne ring, knurled in the middle
  twist.add(new Mesh(lathe([
    { r: 0.93, y: 3.98, ao: 0.7 }, { r: 1.016, y: 3.98, round: 0.022 }, { r: 1.016, y: 4.55, round: 0.022 }, { r: 0.86, y: 4.55, ao: 0.75 },
  ], { segments: 432, flutes: { count: 108, depth: 0.011, from: 4.15, to: 4.39, fade: 0.025, sharp: 2.4 } }), gold));

  // upper casing: brushed gold sleeve with a rolled lip; dark inside
  body.add(new Mesh(lathe([
    { r: 0.84, y: 4.5, ao: 0.7 }, { r: 0.86, y: 4.56, round: 0.01, ao: 0.78 }, { r: 0.86, y: 6.85, round: 0.05 },
    { r: 0.66, y: 6.85, round: 0.035 }, { r: 0.66, y: 6.45, ao: 0.42 }, { r: 0.66, y: 5.4, ao: 0.12 }, { r: 0.66, y: 4.6, ao: 0.08 },
  ], { segments: 160 }), brushed));

  // inner barrel: the cup that carries the wax (just shows inside the mouth when extended)
  rise.add(new Mesh(lathe([
    { r: 0.585, y: 1.06, ao: 0.55 }, { r: 0.585, y: 1.2, round: 0.012, ao: 0.7 }, { r: 0.637, y: 1.2, round: 0.012, ao: 0.75 },
    { r: 0.637, y: 0.6, ao: 0.35 }, { r: 0.637, y: -0.12, ao: 0.2 }, { r: 0, y: -0.12, ao: 0.2 },
  ], { segments: 128 }), gold));

  // the wax bullet, standing in its cup
  const wb = new Mesh(bullet({ r: LIP.bulletRadius, tip: 2.85, slant: 48, soft: 0.24, dome: 4.6 }), waxMat);
  rise.add(wb);

  // cap: lacquer shell, darker inside, rounded mouth and top
  cap.add(new Mesh(lathe([
    { r: 0, y: 3.21, ao: 0.18 }, { r: 0.876, y: 3.21, round: 0.08, ao: 0.2 }, { r: 0.876, y: 1.2, ao: 0.35 }, { r: 0.876, y: 0.02, ao: 0.72 },
    { r: 0.876, y: 0, round: 0.02, ao: 0.85 }, { r: 1.0, y: 0, round: 0.03 }, { r: 1.0, y: LIP.capHeight - 0.03, round: 0.16 }, { r: 0.62, y: LIP.capHeight + 0.03, round: 0.5 }, { r: 0, y: LIP.capHeight + 0.055 },
  ], { segments: 128 }), plum));

  const setExtension = (e: number) => { rise.position.y = LIP.bulletDown + (LIP.bulletUp - LIP.bulletDown) * e; };
  setExtension(0);

  return {
    body, twist, rise, cap, bullet: wb, waxMat, setExtension,
    setShade: (c) => setShade(waxMat, c),
  };
}
