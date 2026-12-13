import { CircleGeometry, Color, Group, Mesh, type MeshPhysicalMaterial, type Scene, type Texture, type WebGLRenderer } from "three";
import { Reflector } from "three/addons/objects/Reflector.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { lathe, roundRectShape, sectorShape, slab, withAO as aoAttr } from "../geometry";
import { champagne, lacquer, powder, setShade } from "../materials";

/**
 * A pressed-powder compact, modelled at true size (Ø72 mm, 12 mm closed).
 *
 * Pink lacquer shell, a champagne-gold pan divided by fine gold spokes into
 * pressed-powder wedges, a gold hinge with three knuckles at the back, a push
 * clasp at the front, and a real mirror in the lid: it reflects the actual
 * powder below it and the studio around it.
 */
export const COMPACT = {
  R: 3.6,
  rim: 0.72,
  hingeZ: -3.66,
  panFloor: 0.36,
  powderTop: 0.62,
  mirrorR: 2.985,
};

export interface CompactModel {
  root: Group;
  /** rotates about the hinge: set .rotation.x = -angle to open */
  lid: Group;
  wedges: Mesh[];
  mirror: Reflector;
  /** the push button at the front */
  button: Mesh;
  setWedgeColor(i: number, c: Color): void;
}

const MirrorShader = (radius: number) => ({
  name: "SimaMirror",
  uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix; varying vec4 vUv; varying vec2 vLocal;
    #include <common>
    #include <logdepthbuf_pars_vertex>
    void main() {
      vUv = textureMatrix * vec4(position, 1.0);
      vLocal = position.xy;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      #include <logdepthbuf_vertex>
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 color; uniform sampler2D tDiffuse; varying vec4 vUv; varying vec2 vLocal;
    #include <logdepthbuf_pars_fragment>
    void main() {
      #include <logdepthbuf_fragment>
      vec3 r = texture2DProj(tDiffuse, vUv).rgb;
      float e = smoothstep(0.94, 1.0, length(vLocal) / ${radius.toFixed(4)});
      gl_FragColor = vec4(r * color * (1.0 - 0.18 * e), 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});

export function buildCompact(shades: string[], opts: { mirrorSize: number; multisample: number; env: () => Texture | null; single?: boolean }): CompactModel {
  const shell = lacquer("#E8257D", { rough: 0.3 });
  const gold = champagne("polished");
  const satin = champagne("satin");
  const root = new Group();

  // base shell with its well
  root.add(new Mesh(lathe([
    { r: 0, y: 0, ao: 0.9 }, { r: 3.6, y: 0, round: 0.32 }, { r: 3.6, y: 0.72, round: 0.07 },
    { r: 3.34, y: 0.72, round: 0.03, ao: 0.9 }, { r: 3.34, y: 0.3, ao: 0.4 }, { r: 0, y: 0.3, ao: 0.4 },
  ], { segments: 192 }), shell));

  // the metal pan
  root.add(new Mesh(lathe([
    { r: 0, y: 0.3 }, { r: 3.3, y: 0.3, round: 0.02, ao: 0.5 }, { r: 3.3, y: 0.665, round: 0.03, ao: 0.85 },
    { r: 3.21, y: 0.665, round: 0.02 }, { r: 3.21, y: 0.36, ao: 0.4 }, { r: 0, y: 0.36, ao: 0.4 },
  ], { segments: 192 }), satin));

  const wedges: Mesh[] = [];
  if (opts.single) {
    // one round cake of pressed powder (used for product pictures)
    const cake = new Mesh(lathe([
      { r: 0, y: 0 }, { r: 3.17, y: 0, ao: 0.6 }, { r: 3.17, y: 0.2, round: 0.05 }, { r: 3.0, y: 0.26, round: 0.25 }, { r: 0, y: 0.28 },
    ], { segments: 160 }), powder(shades[0]));
    cake.position.y = COMPACT.panFloor;
    wedges.push(cake);
    root.add(cake);
  } else {
  // polished centre boss
  root.add(new Mesh(lathe([
    { r: 0, y: 0.36 }, { r: 0.6, y: 0.36, ao: 0.5 }, { r: 0.6, y: 0.6, round: 0.06 }, { r: 0.44, y: 0.69, round: 0.12 }, { r: 0, y: 0.71 },
  ], { segments: 96 }), gold));

  // pressed powder wedges and the gold spokes between them
  const n = shades.length, step = (Math.PI * 2) / n;
  shades.forEach((hex, i) => {
    const w = new Mesh(slab(sectorShape(0.66, 3.17, i * step, (i + 1) * step, 0.085), COMPACT.powderTop - COMPACT.panFloor, 0.045, 0.6), powder(hex));
    w.position.y = COMPACT.panFloor;
    w.userData.index = i;
    wedges.push(w);
    root.add(w);
    const spoke = new Mesh(slab(roundRectShape(2.62, 0.075, 0.03), 0.305, 0.014, 0.6), satin);
    spoke.geometry.translate(1.92, 0, 0);
    spoke.position.y = COMPACT.panFloor;
    spoke.rotation.y = i * step;      // shape angles run from +x towards -z, matching the wedges
    root.add(spoke);
  });
  }

  // hinge: two knuckles on the base, one on the lid
  const knuckle = (x0: number, x1: number) => {
    const g = lathe([{ r: 0, y: x0 }, { r: 0.14, y: x0, round: 0.035 }, { r: 0.14, y: x1, round: 0.035 }, { r: 0, y: x1 }], { segments: 48 });
    g.rotateZ(-Math.PI / 2);
    return g;
  };
  for (const [a, b] of [[-0.82, -0.33], [0.33, 0.82]]) {
    const k = new Mesh(knuckle(a, b), gold);
    k.position.set(0, COMPACT.rim, COMPACT.hingeZ);
    root.add(k);
    const leaf = new Mesh(aoAttr(new RoundedBoxGeometry(b - a, 0.2, 0.3, 2, 0.04), 0.85), gold);
    leaf.position.set((a + b) / 2, COMPACT.rim - 0.12, COMPACT.hingeZ + 0.1);
    root.add(leaf);
  }

  // push clasp at the front
  const button = new Mesh(aoAttr(new RoundedBoxGeometry(0.9, 0.3, 0.2, 3, 0.07), 0.95), gold);
  button.position.set(0, 0.46, COMPACT.R - 0.04);
  root.add(button);

  // ── the lid, built around its hinge axis ──
  const lid = new Group();
  lid.position.set(0, COMPACT.rim + 0.004, COMPACT.hingeZ);
  root.add(lid);
  const lidBody = new Group();
  lidBody.position.z = -COMPACT.hingeZ;
  lid.add(lidBody);

  lidBody.add(new Mesh(lathe([
    { r: 0, y: 0, ao: 0.85 }, { r: 3.6, y: 0, round: 0.05 }, { r: 3.6, y: 0.33, round: 0.1 },
    { r: 3.42, y: 0.43, round: 0.14 }, { r: 2.6, y: 0.515, round: 0.4 }, { r: 1.2, y: 0.54, round: 0.4 }, { r: 0, y: 0.545 },
  ], { segments: 192 }), shell));

  // gold bezel holding the mirror
  lidBody.add(new Mesh(lathe([
    { r: 2.97, y: 0, ao: 0.8 }, { r: 2.97, y: -0.045, round: 0.012 }, { r: 3.3, y: -0.045, round: 0.02 }, { r: 3.3, y: 0, ao: 0.8 },
  ], { segments: 192 }), gold));

  // the mirror
  const mirror = new Reflector(new CircleGeometry(COMPACT.mirrorR, 128), {
    textureWidth: opts.mirrorSize, textureHeight: opts.mirrorSize, clipBias: 0.002, multisample: opts.multisample,
    color: new Color().setRGB(0.86, 0.885, 0.89), shader: MirrorShader(COMPACT.mirrorR),
  });
  mirror.rotation.x = Math.PI / 2;           // faces down out of the lid
  mirror.position.y = -0.014;
  const reflect = mirror.onBeforeRender;
  // the reflection shows the studio around the compact, not an empty void
  mirror.onBeforeRender = function (renderer: WebGLRenderer, scene: Scene, camera, ...rest) {
    const bg = scene.background, blur = scene.backgroundBlurriness, intensity = scene.backgroundIntensity;
    scene.background = opts.env(); scene.backgroundBlurriness = 0.04; scene.backgroundIntensity = 1;
    (reflect as (...a: unknown[]) => void).call(this, renderer, scene, camera, ...rest);
    scene.background = bg; scene.backgroundBlurriness = blur; scene.backgroundIntensity = intensity;
  };
  lidBody.add(mirror);

  // the lip of the clasp on the lid
  const tab = new Mesh(aoAttr(new RoundedBoxGeometry(0.78, 0.16, 0.16, 3, 0.06), 0.95), gold);
  tab.position.set(0, 0.12, COMPACT.R + 0.02);
  lidBody.add(tab);

  return {
    root, lid, wedges, mirror, button,
    setWedgeColor: (i, c) => setShade(wedges[i].material as MeshPhysicalMaterial, c),
  };
}
