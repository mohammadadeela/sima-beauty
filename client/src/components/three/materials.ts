import {
  Color, DataTexture, LinearMipmapLinearFilter, LinearFilter, MeshPhysicalMaterial, NoColorSpace, RepeatWrapping, RGBAFormat,
  Vector2, type Material, type WebGLProgramParametersWithUniforms,
} from "three";

/**
 * Physically based materials for cosmetic packaging.
 *
 * What makes them read as manufactured rather than rendered:
 *  - lacquer has a clear coat with a faint orange-peel ripple, like real spray finish
 *  - metal is a pale champagne gold, lathe-turned, with stretched highlights
 *  - lipstick wax is satin, slightly translucent, with a micro texture of the mould
 *  - pressed powder is grainy and catches light only softly
 *  - every mesh carries baked ambient occlusion, so crevices and insides are darker
 */

// ───────────────────────────── shader patches ─────────────────────────────

type Patch = (shader: WebGLProgramParametersWithUniforms) => void;
const patches = new WeakMap<Material, { keys: string[]; fns: Patch[] }>();

/** Add a shader patch to a material (patches can be stacked). */
export function addPatch<T extends Material>(m: T, key: string, fn: Patch): T {
  const p = patches.get(m) ?? { keys: [], fns: [] };
  if (p.keys.includes(key)) return m;
  p.keys.push(key); p.fns.push(fn);
  patches.set(m, p);
  m.onBeforeCompile = (shader) => { for (const f of p.fns) f(shader); };
  m.customProgramCacheKey = () => p.keys.join("|");
  m.needsUpdate = true;
  return m;
}

/** Use the `ao` vertex attribute baked into every mesh as ambient occlusion. */
export function withAO<T extends Material>(m: T): T {
  return addPatch(m, "vao", (s) => {
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float ao;\nvarying float vAo;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvAo = ao;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vAo;")
      .replace("#include <aomap_fragment>", /* glsl */ `
        float ambientOcclusion = clamp(vAo, 0.0, 1.0);
        reflectedLight.indirectDiffuse *= ambientOcclusion;
        reflectedLight.directDiffuse *= mix(1.0, ambientOcclusion, 0.6);
        #if defined( USE_CLEARCOAT )
          clearcoatSpecularIndirect *= ambientOcclusion;
        #endif
        #if defined( USE_SHEEN )
          sheenSpecularIndirect *= ambientOcclusion;
        #endif
        #if defined( USE_ENVMAP ) && defined( STANDARD )
          float dotNVao = saturate( dot( geometryNormal, geometryViewDir ) );
          reflectedLight.indirectSpecular *= computeSpecularOcclusion( dotNVao, ambientOcclusion, material.roughness );
        #endif
      `);
  });
}

/** One layer of fine surface relief: noise frequency per axis (object space) and the slope it gives. */
export interface Relief { k: [number, number, number]; slope: number }

const RELIEF_GLSL = /* glsl */ `
uniform mat3 normalMatrix;
varying vec3 vSbObj;
float sbHash(vec3 p) { p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
// value noise and its analytic gradient
vec4 sbNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x), u = f * f * (3.0 - 2.0 * f), du = 6.0 * f * (1.0 - f);
  float a = sbHash(i), b = sbHash(i + vec3(1, 0, 0)), c = sbHash(i + vec3(0, 1, 0)), d = sbHash(i + vec3(1, 1, 0));
  float e = sbHash(i + vec3(0, 0, 1)), g = sbHash(i + vec3(1, 0, 1)), h = sbHash(i + vec3(0, 1, 1)), k = sbHash(i + vec3(1, 1, 1));
  float k1 = b - a, k2 = c - a, k3 = e - a, k4 = a - b - c + d, k5 = a - c - e + h, k6 = a - b - e + g, k7 = -a + b + c - d + e - g - h + k;
  float v = a + k1 * u.x + k2 * u.y + k3 * u.z + k4 * u.x * u.y + k5 * u.y * u.z + k6 * u.z * u.x + k7 * u.x * u.y * u.z;
  return vec4(v, du * vec3(k1 + k4 * u.y + k6 * u.z + k7 * u.y * u.z, k2 + k5 * u.z + k4 * u.x + k7 * u.z * u.x, k3 + k6 * u.x + k5 * u.y + k7 * u.x * u.y));
}
// tilt a view-space normal by the relief; fades out before it could shimmer
vec3 sbRelief(vec3 n, vec3 k, float slope) {
  vec3 q = vSbObj * k;
  float fade = 1.0 - smoothstep(0.3, 0.75, length(fwidth(q)));
  vec3 g = sbNoise(q).yzw * k * (slope / max(k.x, max(k.y, k.z))) * fade;
  vec3 gv = normalMatrix * g;
  return normalize(n - (gv - dot(gv, n) * n));
}
`;

/**
 * Fine relief computed from the object's own coordinates, so it never stretches
 * or pinches (flat ends of a cap, the tip of a bullet) the way a texture would.
 * `coat` ripples the clear coat (orange peel), `base` the surface itself.
 */
export function withRelief<T extends Material>(m: T, o: { coat?: Relief[]; base?: Relief[] }): T {
  const line = (target: string, layers: Relief[]) =>
    layers.map((l) => `${target} = sbRelief(${target}, vec3(${l.k.map((v) => v.toFixed(3)).join(", ")}), ${l.slope.toFixed(4)});`).join("\n");
  const key = "relief:" + JSON.stringify(o);
  return addPatch(m, key, (s) => {
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vSbObj;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSbObj = transformed;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\n" + RELIEF_GLSL);
    if (o.base) s.fragmentShader = s.fragmentShader.replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n" + line("normal", o.base));
    if (o.coat) s.fragmentShader = s.fragmentShader.replace("#include <clearcoat_normal_fragment_maps>", "#include <clearcoat_normal_fragment_maps>\n" + line("clearcoatNormal", o.coat));
  });
}

// ───────────────────────────── procedural textures ─────────────────────────────

function rng(seed: number) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Seamlessly tiling value noise with separate cell counts across (u) and along (v). */
function noise(size: number, cu: number, cv: number, rand: () => number): Float32Array {
  const grid = new Float32Array(cu * cv).map(() => rand());
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const fy = (y / size) * cv, iy = Math.floor(fy), ty0 = fy - iy, ty = ty0 * ty0 * (3 - 2 * ty0);
    const y0 = iy % cv, y1 = (iy + 1) % cv;
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * cu, ix = Math.floor(fx), tx0 = fx - ix, tx = tx0 * tx0 * (3 - 2 * tx0);
      const x0 = ix % cu, x1 = (ix + 1) % cu;
      const a = grid[y0 * cu + x0], b = grid[y0 * cu + x1], c = grid[y1 * cu + x0], d = grid[y1 * cu + x1];
      out[y * size + x] = a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
    }
  }
  return out;
}

function layered(size: number, layers: [cu: number, cv: number, amp: number][], seed: number) {
  const rand = rng(seed), h = new Float32Array(size * size);
  for (const [cu, cv, amp] of layers) { const n = noise(size, cu, cv, rand); for (let i = 0; i < h.length; i++) h[i] += (n[i] - 0.5) * amp; }
  return h;
}

/** Turn a height field into a tangent-space normal map. */
function normalMap(h: Float32Array, size: number, strength: number): DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const l = h[y * size + ((x - 1 + size) % size)], r = h[y * size + ((x + 1) % size)];
      const d = h[((y - 1 + size) % size) * size + x], u = h[((y + 1) % size) * size + x];
      const nx = (l - r) * strength, ny = (d - u) * strength, len = Math.hypot(nx, ny, 1);
      const k = (y * size + x) * 4;
      data[k] = ((nx / len) * 0.5 + 0.5) * 255; data[k + 1] = ((ny / len) * 0.5 + 0.5) * 255; data[k + 2] = ((1 / len) * 0.5 + 0.5) * 255; data[k + 3] = 255;
    }
  const t = new DataTexture(data, size, size, RGBAFormat);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.colorSpace = NoColorSpace; t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

let cache: Record<string, DataTexture> | null = null;
/** The shared detail maps (made once per page, tiny, and tile seamlessly). */
export function detailMaps() {
  if (cache) return cache;
  const S = 256;
  cache = {
    // pressed powder grain
    grain: normalMap(layered(S, [[48, 48, 1], [96, 96, 0.6]], 37), S, 14),
    // lathe-turned metal: hairlines running around the part
    turned: normalMap(layered(S, [[2, 160, 1], [3, 64, 0.5]], 41), S, 5),
  };
  return cache;
}

// ───────────────────────────── the materials ─────────────────────────────

const srgb = (hex: string) => new Color(hex);
const tile = (t: DataTexture, k: number) => { const c = t.clone(); c.repeat.set(k, k); c.needsUpdate = true; return c; };

/** Deep sprayed lacquer with a glassy clear coat. */
export function lacquer(hex: string, o: { rough?: number; coatRough?: number; peel?: number } = {}) {
  const peel = o.peel ?? 0.0015;
  const c = srgb(hex);
  // pigment shows in the base layer's soft reflections; the clear coat on top stays crisp and white
  const hsl = { h: 0, s: 0, l: 0 }; c.getHSL(hsl);
  const pigment = new Color().setHSL(hsl.h, Math.min(1, hsl.s * 0.9 + 0.1), 0.55);
  return withRelief(withAO(new MeshPhysicalMaterial({
    color: c, metalness: 0, roughness: o.rough ?? 0.34, specularIntensity: 0.6, specularColor: pigment,
    clearcoat: 1, clearcoatRoughness: o.coatRough ?? 0.035,
  })), { coat: [{ k: [12, 12, 12], slope: peel }, { k: [27, 27, 27], slope: peel * 0.6 }] });
}

/** Pale champagne gold, lathe turned. `finish` sets how polished it is. */
export function champagne(finish: "polished" | "satin" | "brushed" = "polished") {
  const maps = detailMaps();
  const m = new MeshPhysicalMaterial({
    color: new Color().setRGB(0.93, 0.77, 0.52), metalness: 1,
    roughness: finish === "polished" ? 0.14 : finish === "satin" ? 0.24 : 0.3,
    anisotropy: finish === "polished" ? 0.25 : finish === "satin" ? 0.55 : 0.85, anisotropyRotation: Math.PI / 2,
  });
  if (finish !== "polished") { m.normalMap = tile(maps.turned, 1); m.normalScale.set(0.18, 0.18); }
  return withAO(m);
}

/** Cream lipstick wax: satin sheen, a touch of translucency, mould micro-texture. */
export function wax(hex: string) {
  const c = srgb(hex);
  const m = new MeshPhysicalMaterial({
    color: c, metalness: 0, roughness: 0.3, specularIntensity: 1,
    sheen: 0.45, sheenRoughness: 0.55, sheenColor: c.clone().lerp(new Color(1, 1, 1), 0.35),
    emissive: c.clone().multiplyScalar(0.06),
  });
  m.userData.glow = 0.06;
  // faint streaks from the mould along the bullet, and a very fine grain
  return withRelief(withAO(m), { base: [{ k: [26, 1.6, 26], slope: 0.035 }, { k: [38, 38, 38], slope: 0.02 }] });
}

/** Pressed powder: matte, grainy, soft velvety edges. */
export function powder(hex: string) {
  const maps = detailMaps();
  const c = srgb(hex);
  return withAO(new MeshPhysicalMaterial({
    color: c, metalness: 0, roughness: 0.92, specularIntensity: 0.25,
    sheen: 0.6, sheenRoughness: 0.85, sheenColor: c.clone().lerp(new Color(1, 1, 1), 0.5),
    normalMap: tile(maps.grain, 1), normalScale: new Vector2(0.45, 0.45),
  }));
}

/** Moulded plastic (necks, stems, inserts). */
export function plastic(hex: string, rough = 0.42, coat = 0) {
  return withAO(new MeshPhysicalMaterial({ color: srgb(hex), metalness: 0, roughness: rough, specularIntensity: 0.5, clearcoat: coat, clearcoatRoughness: 0.08 }));
}

/** Brushed steel (the twisted wire inside a mascara brush, a powder pan). */
export function steel(rough = 0.3) {
  return withAO(new MeshPhysicalMaterial({ color: new Color().setRGB(0.62, 0.62, 0.64), metalness: 1, roughness: rough, anisotropy: 0.6, anisotropyRotation: Math.PI / 2 }));
}

/** Set a material's base colour from a hex string, keeping its extras in step. */
export function setShade(m: MeshPhysicalMaterial, c: Color) {
  m.color.copy(c);
  if (m.sheen > 0) m.sheenColor.copy(c).lerp(new Color(1, 1, 1), m.roughness > 0.8 ? 0.5 : 0.35);
  if (m.userData.glow) m.emissive.copy(c).multiplyScalar(m.userData.glow);
}
