import { Color, NeutralToneMapping, PerspectiveCamera, Scene, SRGBColorSpace, WebGLRenderer, type Material, type Mesh, type Object3D, type Texture } from "three";
import { ContactShadow } from "./shadow";
import { Studio, type StudioPreset } from "./studio";

/** How lively a scene is right now: `active` draws every frame, `idle` about 30 times a second, `still` only when asked. */
export type Activity = "active" | "idle" | "still";

export interface StageOptions {
  container: HTMLElement;
  preset: StudioPreset;
  tint: Color;
  fov: number;
  onReady: () => void;
  onFail: () => void;
  exposure?: number;
  shadow?: { width: number; depth: number; far: number; resolution: number; opacity: number; darkness?: number; blur?: number; y?: number };
}

/**
 * Everything a live product scene needs, done once and done carefully:
 *  - a colour-managed renderer with filmic, colour-true tone mapping
 *  - the studio light rig and soft contact shadows
 *  - draws only while the scene is on screen and the tab is visible
 *  - draws at full speed while something moves, slower when idle, not at all when still
 *  - sharpness matched to the screen, lowered automatically on slow devices
 *  - releases every GPU resource when the component goes away
 */
export class Stage {
  readonly canvas: HTMLCanvasElement;
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera: PerspectiveCamera;
  readonly studio: Studio;
  readonly shadow?: ContactShadow;
  readonly mobile: boolean;
  width = 0; height = 0;
  /** Objects left out of the contact shadow. */
  shadowHide: Object3D[] = [];
  /** Advance the scene; returns how lively it is now. */
  update: (dt: number, t: number) => Activity = () => "still";
  onResize: (w: number, h: number) => void = () => {};

  private raf = 0;
  private visible = false;
  private pageVisible = !document.hidden;
  private last = 0;
  private elapsed = 0;
  private wantRender = true;
  private sinceRender = 0;
  private ready = false;
  private disposed = false;
  /** shaders are compiled in the background before the first frame, so the page never waits on them */
  private compiled: "no" | "busy" | "yes" = "no";
  private dpr: number;
  private samples: number[] = [];
  private downgrades = 0;
  private ro: ResizeObserver;
  private io: IntersectionObserver;
  private cleanups: (() => void)[] = [];

  constructor(private o: StageOptions) {
    this.canvas = document.createElement("canvas");
    Object.assign(this.canvas.style, { position: "absolute", inset: "0", width: "100%", height: "100%", display: "block", opacity: "0", transition: "opacity .9s ease" });
    o.container.appendChild(this.canvas);
    this.mobile = matchMedia("(pointer: coarse)").matches || Math.min(screen.width, screen.height) < 700;
    try {
      this.renderer = new WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch (e) {
      this.canvas.remove();
      throw e;
    }
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.toneMappingExposure = o.exposure ?? 1;
    // phones: start at 1.5× (sharp on any phone screen, far fewer pixels than 3×); computers up to 2×
    this.dpr = Math.min(window.devicePixelRatio || 1, this.mobile ? 1.5 : 2);
    this.renderer.setPixelRatio(this.dpr);

    this.camera = new PerspectiveCamera(o.fov, 1, 1, 400);
    this.studio = new Studio(this.renderer, o.preset, o.tint, this.mobile ? 128 : 256);
    this.scene.environment = this.studio.texture;
    if (o.shadow) {
      this.shadow = new ContactShadow({ ...o.shadow, resolution: this.mobile ? Math.min(o.shadow.resolution, 256) : o.shadow.resolution });
      this.shadow.mesh.position.y = o.shadow.y ?? 0;
      this.scene.add(this.shadow.mesh);
    }

    this.canvas.addEventListener("webglcontextlost", this.onLost);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(o.container);
    this.io = new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; this.kick(); }, { rootMargin: "100px" });
    this.io.observe(o.container);
    document.addEventListener("visibilitychange", this.onPage);
    this.resize();
  }

  /** Ask for one more frame (after a prop change, a pointer move...). */
  invalidate() { this.wantRender = true; this.kick(); }

  /** Run something when the stage is torn down (listeners, extra GPU resources). */
  onDispose(fn: () => void) { this.cleanups.push(fn); }

  /** Re-colour the studio walls. */
  setTint(c: Color) { this.studio.setTint(c); this.scene.environment = this.studio.texture; this.invalidate(); }

  private running() { return this.visible && this.pageVisible && !this.disposed; }

  private kick() {
    if (this.running() && !this.raf) { this.last = performance.now(); this.raf = requestAnimationFrame(this.tick); }
  }

  private tick = () => {
    this.raf = 0;
    if (!this.running() || !this.width) return;
    if (this.compiled !== "yes") {
      if (this.compiled === "no") {
        this.compiled = "busy";
        const done = () => { this.compiled = "yes"; this.last = performance.now(); this.invalidate(); };
        this.renderer.compileAsync(this.scene, this.camera).then(done, done);
      }
      return;
    }
    // one clock for everything (some browsers stamp animation frames from a different origin)
    const now = performance.now();
    const dt = Math.min(Math.max((now - this.last) / 1000, 0), 1 / 20);
    this.last = now;
    this.elapsed += dt;
    const act = this.update(dt, this.elapsed);
    this.sinceRender += dt;
    if (act === "active" || this.wantRender || (act === "idle" && this.sinceRender >= (this.mobile ? 1 / 20 : 1 / 32))) {
      this.wantRender = false;
      this.render();
      if (act === "active") this.measure(dt);
      this.sinceRender = 0;
    }
    if (act !== "still" || this.wantRender) this.raf = requestAnimationFrame(this.tick);
  };

  render() {
    this.shadow?.update(this.renderer, this.scene, this.shadowHide);
    this.renderer.render(this.scene, this.camera);
    if (!this.ready) { this.ready = true; this.canvas.style.opacity = "1"; this.o.onReady(); }
  }

  /** If the device can't keep up while things move, draw fewer pixels. */
  private measure(dt: number) {
    if (this.elapsed < 1.2 || this.downgrades >= 2 || this.dpr <= 1) return;
    this.samples.push(dt);
    if (this.samples.length < 50) return;
    const avg = this.samples.reduce((a, b) => a + b, 0) / this.samples.length;
    this.samples = [];
    if (avg > 1 / 38) {
      this.downgrades++;
      this.dpr = Math.max(1, this.dpr - 0.5);
      this.renderer.setPixelRatio(this.dpr);
      this.resize(true);
    }
  }

  private resize(force = false) {
    const w = this.o.container.clientWidth, h = this.o.container.clientHeight;
    if (!w || !h || (!force && w === this.width && h === this.height)) return;
    this.width = w; this.height = h;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.onResize(w, h);
    this.invalidate();
  }

  private onPage = () => { this.pageVisible = !document.hidden; this.kick(); };
  private onLost = (e: Event) => { e.preventDefault(); this.o.onFail(); };

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect(); this.io.disconnect();
    document.removeEventListener("visibilitychange", this.onPage);
    this.canvas.removeEventListener("webglcontextlost", this.onLost);
    for (const fn of this.cleanups) fn();
    const seen = new Set<unknown>();
    const free = (m: Material) => {
      if (seen.has(m)) return; seen.add(m);
      for (const v of Object.values(m)) if (v && (v as Texture).isTexture) (v as Texture).dispose();
      m.dispose();
    };
    this.scene.traverse((obj) => {
      const mesh = obj as Mesh;
      if (!mesh.isMesh) return;
      if (!seen.has(mesh.geometry)) { seen.add(mesh.geometry); mesh.geometry.dispose(); }
      (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach(free);
    });
    this.shadow?.dispose();
    this.studio.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }
}
