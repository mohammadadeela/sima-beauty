import {
  BufferAttribute, Color, ConeGeometry, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshPhysicalMaterial, Quaternion, Vector3,
} from "three";
import { lathe, thread } from "../geometry";
import { addPatch, champagne, lacquer, plastic, steel, withAO } from "../materials";

/**
 * A mascara, modelled at true size (1 unit = 10 mm).
 *
 * The wand is fixed inside the cap, exactly like the real thing: you unscrew
 * the cap (its fluted grip shows the turn), lift it, and the stem slides out
 * through the wiper in the neck, bringing the brush with it. The brush is
 * ~2,200 individual tapered fibres set around a twisted wire core; fibres
 * squeeze through the wiper and spring back as they come out, so nothing ever
 * passes through the tube.
 */
export const MASC = {
  R: 0.8,
  shoulder: 7.1,
  wiperTop: 8.33,
  openR: 0.15,
  capHeight: 4.9,
  pitch: 0.24,
  /** wand coordinates (origin at the cap mouth, brush hanging down) */
  brushTop: -3.13,
  brushTip: -5.83,
};

export interface Mascara {
  /** tube, neck, thread and wiper */
  tube: Group;
  /** cap, stem and brush: origin at the cap mouth, on the tube axis */
  wand: Group;
  /** tell the fibres where the wiper opening is, in wand coordinates */
  setOpening(y: number): void;
}

export function buildMascara(): Mascara {
  const pink = lacquer("#E8257D", { rough: 0.3 });
  const plum = lacquer("#2D0F24");
  const gold = champagne("polished");
  const neckMat = plastic("#1E0A17", 0.5);
  const rubber = plastic("#120910", 0.62);
  const stemMat = plastic("#0F070C", 0.22, 0.6);

  const tube = new Group(), wand = new Group();

  // tube body: glossy pink lacquer, flat shoulder at the top
  tube.add(new Mesh(lathe([
    { r: 0, y: 0, ao: 0.92 }, { r: 0.8, y: 0, round: 0.2 }, { r: 0.8, y: 7.1, round: 0.06 },
    { r: 0.6, y: 7.1, round: 0.025, ao: 0.82 }, { r: 0.55, y: 7.1, ao: 0.55 }, { r: 0.55, y: 6.9, ao: 0.4 },
  ], { segments: 128 }), pink));

  // neck with its moulded screw thread
  tube.add(new Mesh(lathe([
    { r: 0.5, y: 7.0, ao: 0.4 }, { r: 0.56, y: 7.08, round: 0.01, ao: 0.55 }, { r: 0.56, y: 8.25, round: 0.035 }, { r: 0.37, y: 8.25, ao: 0.8 },
  ], { segments: 96 }), neckMat));
  tube.add(new Mesh(thread(0.566, 7.32, MASC.pitch, 2.2, 0.038), neckMat));

  // the wiper insert: soft polymer with a small opening for the stem
  tube.add(new Mesh(lathe([
    { r: 0.37, y: 8.2, ao: 0.7 }, { r: 0.37, y: 8.33, round: 0.035 }, { r: MASC.openR + 0.035, y: 8.33, round: 0.03 },
    { r: MASC.openR, y: 8.22, round: 0.02, ao: 0.55 }, { r: MASC.openR, y: 7.8, ao: 0.15 }, { r: MASC.openR, y: 7.0, ao: 0.05 },
  ], { segments: 96 }), rubber));

  // cap: fluted plum lacquer over a polished gold mouth ring; bore inside for the neck
  wand.add(new Mesh(lathe([
    { r: 0, y: 1.62, ao: 0.15 }, { r: 0.62, y: 1.62, round: 0.04, ao: 0.18 }, { r: 0.62, y: 0.42, ao: 0.4 },
    { r: 0.79, y: 0.42, round: 0 }, { r: 0.8, y: 0.44, round: 0.01 },
    { r: 0.8, y: MASC.capHeight, round: 0.17 }, { r: 0, y: MASC.capHeight },
  ], { segments: 336, flutes: { count: 28, depth: 0.028, from: 0.62, to: 4.62, fade: 0.14, sharp: 1.1 } }), plum));
  wand.add(new Mesh(lathe([
    { r: 0.62, y: 0.42, ao: 0.5 }, { r: 0.62, y: 0, round: 0.015, ao: 0.7 }, { r: 0.812, y: 0, round: 0.02 }, { r: 0.812, y: 0.42, round: 0.02 }, { r: 0.79, y: 0.42 },
  ], { segments: 128 }), gold));

  // stem: glossy black, tapering, held in a plug inside the cap
  wand.add(new Mesh(lathe([
    { r: 0, y: 1.62 }, { r: 0.28, y: 1.62, ao: 0.2 }, { r: 0.28, y: 0.95, round: 0.04, ao: 0.3 }, { r: 0.135, y: 0.8, round: 0.05, ao: 0.45 },
    { r: 0.125, y: -1.0 }, { r: 0.108, y: -2.95, round: 0.02 }, { r: 0.118, y: -3.0, round: 0.015 }, { r: 0.118, y: -3.16, round: 0.03 }, { r: 0, y: -3.2 },
  ], { segments: 48 }), stemMat));

  // twisted wire core, ending in a small rounded loop
  wand.add(new Mesh(lathe([
    { r: 0, y: MASC.brushTop }, { r: 0.04, y: MASC.brushTop, round: 0 }, { r: 0.036, y: MASC.brushTip + 0.02, round: 0.03 }, { r: 0.02, y: MASC.brushTip - 0.03, round: 0.02 }, { r: 0, y: MASC.brushTip - 0.04 },
  ], { segments: 24 }), steel(0.35)));

  // the fibres
  const fibres = buildFibres();
  wand.add(fibres.mesh);

  return { tube, wand, setOpening: fibres.setOpening };
}

/** Envelope of the brush: radius of the fibre tips along its length (s: 0 = tip, 1 = stem end). */
function envelope(s: number) {
  const body = 0.405 + 0.025 * Math.sin(Math.PI * Math.min(s / 0.75, 1)) - 0.065 * smooth(0.6, 1, s);
  if (s >= 0.16) return body;
  const k = s / 0.16;
  return 0.1 + (body - 0.1) * Math.sqrt(1 - (1 - k) * (1 - k));
}
function smooth(e0: number, e1: number, x: number) { const t = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1); return t * t * (3 - 2 * t); }

function buildFibres() {
  const COUNT = 2200, CORE = 0.034;
  const cone = new ConeGeometry(1, 1, 5, 1, true);
  cone.translate(0, 0.5, 0);
  const p = cone.attributes.position as BufferAttribute, ao = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) ao[i] = 0.35 + 0.65 * p.getY(i);       // roots are in shadow
  cone.setAttribute("ao", new BufferAttribute(ao, 1));

  const mat = withAO(new MeshPhysicalMaterial({ color: new Color("#0c0609"), roughness: 0.34, specularIntensity: 0.7, clearcoat: 0.35, clearcoatRoughness: 0.25 }));
  const uOpenY = { value: 100 }, uOpenR = { value: MASC.openR - CORE }, uNeck = { value: 1.4 };
  addPatch(mat, "fibre-squeeze", (s) => {
    Object.assign(s.uniforms, { uOpenY, uOpenR, uNeck });
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aAxial;\nattribute float aLen;\nuniform float uOpenY, uOpenR, uNeck;")
      .replace("#include <begin_vertex>", /* glsl */ `#include <begin_vertex>
        float above = aAxial - uOpenY;
        float sq = clamp(uOpenR / max(aLen, 1e-3), 0.05, 1.0);
        float k = above > 0.0 ? mix(sq, 1.0, smoothstep(0.0, 0.3, above)) : (above > -uNeck ? sq : 1.0);
        transformed.y *= k;
        transformed.xz *= mix(0.6, 1.0, k);`);
  });

  const mesh = new InstancedMesh(cone, mat, COUNT);
  const axial = new Float32Array(COUNT), len = new Float32Array(COUNT);
  const m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0), dir = new Vector3(), at = new Vector3(), sc = new Vector3();
  let seed = 7;
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const L = MASC.brushTop - MASC.brushTip;
  const c = new Color();
  for (let i = 0; i < COUNT; i++) {
    const s = Math.min(1, Math.max(0, (i + rand()) / COUNT));
    const y = MASC.brushTip + 0.03 + s * (L - 0.05);
    // fibres come out of a twisted wire, so they run in two interleaved spirals, slightly irregular
    const th = (i % 2) * Math.PI + s * L * 34 + (rand() - 0.5) * 0.8;
    dir.set(Math.cos(th), (rand() - 0.5) * 0.36 + (s < 0.15 ? -0.5 * (1 - s / 0.15) : 0), Math.sin(th)).normalize();
    const length = Math.max(0.04, envelope(s) - CORE + (rand() - 0.5) * 0.045);
    const thick = 0.012 + rand() * 0.005;
    at.set(Math.cos(th) * CORE, y, Math.sin(th) * CORE);
    q.setFromUnitVectors(up, dir);
    m.compose(at, q, sc.set(thick, length, thick));
    mesh.setMatrixAt(i, m);
    axial[i] = y; len[i] = length;
    const v = 0.85 + rand() * 0.35;
    mesh.setColorAt(i, c.setRGB(v, v * 0.97, v * 0.98));
  }
  cone.setAttribute("aAxial", new InstancedBufferAttribute(axial, 1));
  cone.setAttribute("aLen", new InstancedBufferAttribute(len, 1));
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  return { mesh, setOpening: (y: number) => { uOpenY.value = y; } };
}
