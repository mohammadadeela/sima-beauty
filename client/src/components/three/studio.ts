import {
  BackSide, Color, DataTexture, DoubleSide, LinearFilter, Mesh, MeshBasicMaterial, PlaneGeometry, PMREMGenerator, RGBAFormat,
  Scene, ShaderMaterial, SphereGeometry, SRGBColorSpace, type Texture, type WebGLRenderer, type WebGLRenderTarget,
} from "three";

/**
 * A photo studio, built for reflections.
 *
 * Product photographers shape glossy objects with large soft boxes and tall
 * strip lights: the strips draw the long clean highlights down the sides of a
 * lipstick or mascara, the big key gives the lacquer its depth, a kicker
 * outlines the top edges. This builds that rig as glowing panels inside a
 * tinted room and bakes it into a pre-filtered environment map, so every
 * material (gold, lacquer, wax, powder, mirror) reflects the same lights at the
 * right sharpness for its roughness.
 */

export type StudioPreset = "hero" | "banner" | "night" | "packshot";

/**
 * One light panel, placed by direction from the product: `az` from the front
 * (+z, where the camera is) towards the right, `el` above the horizon.
 * Vertical walls of a turned product reflect what is near the horizon, so the
 * strips and the key are tall panels centred on it; the overhead and the kicker
 * shape the tops and the bullet's face.
 */
interface Panel { az: number; el: number; dist: number; size: [number, number]; power: number; warm?: number }
interface Rig { panels: Panel[]; wall: number; floor: number; top: number; base: [number, number, number] }

const studioPanels = (k: number, rim: number): Panel[] => [
  { az: -48, el: 3, dist: 12, size: [7.5, 13], power: 5.5 * k },          // big key scrim, front left
  { az: -18, el: 4, dist: 12, size: [0.55, 15], power: 7.5 * k },         // thin accent strip: the crisp line down the front
  { az: -100, el: 0, dist: 11, size: [1.8, 20], power: 10 * k },          // strip on the left
  { az: 106, el: 2, dist: 11, size: [1.4, 20], power: 14 * rim },         // rim strip on the right
  { az: 0, el: 78, dist: 12, size: [10, 9], power: 3.4 * k },             // overhead
  { az: 28, el: -8, dist: 13, size: [9, 4], power: 1.0 * k },             // low front fill
  { az: 175, el: 26, dist: 12, size: [9, 3], power: 2.6 * k, warm: 0.4 }, // kicker behind
];

const RIGS: Record<StudioPreset, Rig> = {
  // the hero lipstick on its shade-coloured stage
  hero: { wall: 0.42, floor: 0.12, top: 0.55, base: [0.06, 0.02, 0.05], panels: studioPanels(1, 1) },
  // the mascara on a light pink banner
  banner: { wall: 0.42, floor: 0.2, top: 0.8, base: [0.06, 0.035, 0.05], panels: studioPanels(1, 0.95) },
  // the compact against the dark plum section
  // plus a broad white card in front, so the open mirror catches a soft bright reflection
  night: { wall: 0.2, floor: 0.06, top: 0.32, base: [0.03, 0.01, 0.025], panels: [...studioPanels(1.1, 1.05), { az: 0, el: 2, dist: 12, size: [12, 7], power: 1.5 }] },
  // product pictures on a pale background
  packshot: { wall: 0.55, floor: 0.28, top: 0.9, base: [0.08, 0.06, 0.07], panels: studioPanels(1, 0.9) },
};

/** A soft box: bright core, gently falling-off edges, like diffusion fabric. */
function softboxTexture(): DataTexture {
  const S = 64, data = new Uint8Array(S * S * 4);
  const sm = (e0: number, e1: number, x: number) => { const t = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1); return t * t * (3 - 2 * t); };
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const u = (x + 0.5) / S, v = (y + 0.5) / S;
      const edge = sm(0, 0.2, Math.min(u, 1 - u)) * sm(0, 0.12, Math.min(v, 1 - v));
      const hot = 1 - 0.18 * ((u - 0.5) ** 2 * 4 + (v - 0.5) ** 2 * 2);
      const k = (y * S + x) * 4;
      data[k] = data[k + 1] = data[k + 2] = Math.round(255 * hot); data[k + 3] = Math.round(255 * edge);
    }
  const t = new DataTexture(data, S, S, RGBAFormat);
  t.magFilter = t.minFilter = LinearFilter; t.colorSpace = SRGBColorSpace; t.needsUpdate = true;
  return t;
}

export class Studio {
  private pmrem: PMREMGenerator;
  private scene = new Scene();
  private room: ShaderMaterial;
  private target: WebGLRenderTarget | null = null;
  private soft = softboxTexture();
  private rig: Rig;

  constructor(renderer: WebGLRenderer, preset: StudioPreset, tint: Color, private size = 256) {
    this.rig = RIGS[preset];
    this.pmrem = new PMREMGenerator(renderer);
    this.room = new ShaderMaterial({
      side: BackSide, depthWrite: false,
      uniforms: { uWall: { value: new Color() }, uFloor: { value: new Color() }, uTop: { value: new Color() } },
      vertexShader: "varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: /* glsl */ `
        uniform vec3 uWall, uFloor, uTop; varying vec3 vDir;
        void main(){
          float y = normalize(vDir).y;
          vec3 c = mix(uFloor, uWall, smoothstep(-0.45, 0.08, y));
          c = mix(c, uTop, smoothstep(0.3, 0.98, y));
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    this.scene.add(new Mesh(new SphereGeometry(40, 32, 16), this.room));
    for (const p of this.rig.panels) {
      const warm = p.warm ?? 0;
      const mat = new MeshBasicMaterial({ map: this.soft, transparent: true, depthWrite: false, side: DoubleSide, color: new Color(1, 1 - 0.06 * warm, 1 - 0.16 * warm).multiplyScalar(p.power) });
      const m = new Mesh(new PlaneGeometry(p.size[0], p.size[1]), mat);
      const az = (p.az * Math.PI) / 180, el = (p.el * Math.PI) / 180;
      m.position.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)).multiplyScalar(p.dist);
      m.lookAt(0, 0, 0);
      this.scene.add(m);
    }
    this.setTint(tint);
  }

  get texture(): Texture { return this.target!.texture; }

  /** Recolour the room (the walls pick up the colour of the page behind the product). */
  setTint(tint: Color) {
    const { wall, floor, top, base } = this.rig;
    const b = new Color(...base);
    (this.room.uniforms.uWall.value as Color).copy(tint).multiplyScalar(wall).add(b);
    (this.room.uniforms.uFloor.value as Color).copy(tint).multiplyScalar(floor).add(b);
    (this.room.uniforms.uTop.value as Color).copy(tint).multiplyScalar(top).lerp(new Color(1, 1, 1), 0.25).add(b);
    const old = this.target;
    this.target = this.pmrem.fromScene(this.scene, 0.02, 0.1, 100, { size: this.size });
    old?.dispose();
  }

  dispose() {
    this.target?.dispose();
    this.pmrem.dispose();
    this.soft.dispose();
    this.scene.traverse((o) => { if ((o as Mesh).isMesh) { (o as Mesh).geometry.dispose(); ((o as Mesh).material as MeshBasicMaterial).dispose(); } });
  }
}
