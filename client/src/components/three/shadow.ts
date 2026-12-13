import {
  Color, HalfFloatType, Mesh, MeshBasicMaterial, MeshDepthMaterial, OrthographicCamera, PlaneGeometry, ShaderMaterial,
  WebGLRenderTarget, type Object3D, type Scene, type WebGLRenderer,
} from "three";

/**
 * Soft contact shadows on an invisible floor.
 *
 * The products are seen from above a little, standing on a surface you can't
 * see: the shadow is what tells your eye where that surface is. It is made by
 * looking up at the objects from the floor, recording how close each part is,
 * and blurring the result, so parts touching the floor cast a dark, crisp
 * shadow and parts higher up a softer, lighter one, exactly as in a studio.
 */
export class ContactShadow {
  readonly mesh: Mesh;
  private cam: OrthographicCamera;
  private rt: WebGLRenderTarget;
  private rtBlur: WebGLRenderTarget;
  private depth: MeshDepthMaterial;
  private blur: ShaderMaterial;
  private quad: Mesh;
  private quadCam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  dirty = true;

  constructor(opts: { width: number; depth: number; far: number; resolution: number; opacity: number; darkness?: number; blur?: number; color?: string }) {
    const { width, depth, far, resolution } = opts;
    const make = () => { const t = new WebGLRenderTarget(resolution, resolution, { type: HalfFloatType }); t.texture.generateMipmaps = false; return t; };
    this.rt = make(); this.rtBlur = make();

    // camera on the floor, looking straight up; screen-right = +x, screen-up = +z
    this.cam = new OrthographicCamera(-width / 2, width / 2, depth / 2, -depth / 2, 0, far);
    this.cam.up.set(0, 0, 1);
    this.cam.lookAt(0, 1, 0);

    const dark = opts.darkness ?? 1.4, tint = new Color(opts.color ?? "#000000");
    this.depth = new MeshDepthMaterial();
    this.depth.depthTest = this.depth.depthWrite = false;
    this.depth.onBeforeCompile = (s) => {
      s.uniforms.uTint = { value: tint };
      s.fragmentShader = s.fragmentShader
        .replace("void main() {", "uniform vec3 uTint;\nvoid main() {")
        .replace("gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );", `gl_FragColor = vec4( uTint, clamp( pow( 1.0 - fragCoordZ, 1.6 ) * ${dark.toFixed(3)}, 0.0, 1.0 ) );`);
    };

    this.blur = new ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: { tMap: { value: null }, uDir: { value: [0, 0] } },
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: /* glsl */ `
        uniform sampler2D tMap; uniform vec2 uDir; varying vec2 vUv;
        void main(){
          vec4 s = texture2D(tMap, vUv) * 0.2270270270;
          s += (texture2D(tMap, vUv + uDir * 1.3846153846) + texture2D(tMap, vUv - uDir * 1.3846153846)) * 0.3162162162;
          s += (texture2D(tMap, vUv + uDir * 3.2307692308) + texture2D(tMap, vUv - uDir * 3.2307692308)) * 0.0702702703;
          gl_FragColor = s;
        }`,
    });
    this.quad = new Mesh(new PlaneGeometry(2, 2), this.blur);
    this.quad.frustumCulled = false;
    this.blurSize = opts.blur ?? 2.5;

    const plane = new PlaneGeometry(width, depth);
    plane.rotateX(-Math.PI / 2);
    const uv = plane.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));   // texture v runs towards +z, like the camera
    this.mesh = new Mesh(plane, new MeshBasicMaterial({ map: this.rt.texture, transparent: true, opacity: opts.opacity, depthWrite: false, toneMapped: false }));
    this.mesh.renderOrder = -1;
    this.mesh.add(this.cam);
  }

  private blurSize: number;

  /** Shift the shadow across its plane (as if the light came from the side). Plane units. */
  setOffset(x: number, z: number) { this.cam.position.set(-x, 0, -z); this.dirty = true; }

  /** Re-draw the shadow from the current positions of everything in `scene`. */
  update(renderer: WebGLRenderer, scene: Scene, hide: Object3D[] = []) {
    if (!this.dirty) return;
    this.dirty = false;
    this.mesh.updateWorldMatrix(true, true);
    const bg = scene.background, over = scene.overrideMaterial, alpha = renderer.getClearAlpha();
    const clear = new Color(); renderer.getClearColor(clear);
    const hidden = [this.mesh, ...hide].map((o) => [o, o.visible] as const);
    hidden.forEach(([o]) => (o.visible = false));
    scene.background = null; scene.overrideMaterial = this.depth;
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(this.rt); renderer.clear();
    renderer.render(scene, this.cam);
    scene.overrideMaterial = over; scene.background = bg;
    hidden.forEach(([o, v]) => (o.visible = v));
    for (const k of [1, 0.45]) this.pass(renderer, this.blurSize * k);
    renderer.setRenderTarget(null);
    renderer.setClearColor(clear, alpha);
  }

  private pass(renderer: WebGLRenderer, size: number) {
    const px = size / this.rt.width;
    this.blur.uniforms.tMap.value = this.rt.texture; this.blur.uniforms.uDir.value = [px, 0];
    renderer.setRenderTarget(this.rtBlur); renderer.render(this.quad, this.quadCam);
    this.blur.uniforms.tMap.value = this.rtBlur.texture; this.blur.uniforms.uDir.value = [0, px];
    renderer.setRenderTarget(this.rt); renderer.render(this.quad, this.quadCam);
  }

  dispose() {
    this.rt.dispose(); this.rtBlur.dispose(); this.depth.dispose(); this.blur.dispose();
    this.quad.geometry.dispose(); this.mesh.geometry.dispose(); (this.mesh.material as MeshBasicMaterial).dispose();
  }
}
