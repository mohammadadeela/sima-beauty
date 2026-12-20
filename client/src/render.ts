// Development only: renders each product model to two images (see script/render-art.mjs).
import { ART_KINDS, type ArtKind } from "@shared/types";
import {
  Box3, Color, InstancedMesh, NeutralToneMapping, NoBlending, PerspectiveCamera, Scene, ShaderMaterial, SRGBColorSpace, Vector3, WebGLRenderer,
  type BufferAttribute, type Material, type Mesh,
} from "three";
import { frame, place } from "@/components/three/camera";
import { paintTint, STILLS } from "@/components/three/products/catalog";
import { logoReady } from "@/components/three/products/print";
import { Studio } from "@/components/three/studio";

const W = 640, H = 768;
const canvas = document.getElementById("c") as HTMLCanvasElement;
const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = SRGBColorSpace;
renderer.toneMapping = NeutralToneMapping;
const studio = new Studio(renderer, "packshot", new Color("#8E6E7B"));
// the shine picture keeps the soft boxes but not the bright room, so it holds only real highlights
// and the browser's tint stays rich instead of washing out
const studioShine = new Studio(renderer, "packshot", new Color("#1E1016"));
const camera = new PerspectiveCamera(24, W / H, 1, 400);

// hides whatever is behind it and draws nothing (transparent)
const hole = new ShaderMaterial({
  vertexShader: "#include <common>\nvoid main() {\n#include <begin_vertex>\n#include <project_vertex>\n}",
  fragmentShader: "void main() { gl_FragColor = vec4(0.0); }",
  blending: NoBlending,
});

/** Like `hole`, but only where a print has ink: the letters are cut out of the tint. */
const letters = (map: unknown) => new ShaderMaterial({
  uniforms: { map: { value: map } },
  vertexShader: "varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: "uniform sampler2D map;\nvarying vec2 vUv;\nvoid main() { if (texture2D(map, vUv).g < 0.5) discard; gl_FragColor = vec4(0.0); }",
  blending: NoBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
});

/** Points on the model's surface, to frame it tightly. */
function surfacePoints(root: Scene): Vector3[] {
  const pts: Vector3[] = [];
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh || !m.visible) return;
    if (m instanceof InstancedMesh) {
      const b = new Box3().setFromObject(m);
      pts.push(b.min.clone(), b.max.clone());
      return;
    }
    const pos = m.geometry.attributes.position as BufferAttribute;
    const step = Math.max(1, Math.floor(pos.count / 400));
    for (let i = 0; i < pos.count; i += step) pts.push(new Vector3().fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld));
  });
  return pts;
}

/** "base": the product with its tintable parts in white. "shine": only the reflections on those tintable parts. */
function renderArt(kind: ArtKind, mode: "base" | "shine"): string {
  const still = STILLS[kind]();
  const scene = new Scene();
  scene.environment = mode === "base" ? studio.texture : studioShine.texture;
  scene.add(still.root);
  paintTint(still, mode);
  const own: Material[] = [];
  scene.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    own.push(...(Array.isArray(m.material) ? m.material : [m.material]));
    if (mode === "shine" && !still.tint.includes(m)) m.material = m.userData.print ? letters(m.userData.print) : hole;
  });
  const fill = still.fill ?? 0.86;
  const v = frame(surfacePoints(scene), still.az, still.el, (camera.fov * Math.PI) / 180, W / H, fill, Math.min(0.94, fill + 0.02));
  place(camera, v);
  renderer.render(scene, camera);
  const url = canvas.toDataURL("image/png");
  scene.traverse((o) => { const m = o as Mesh; if (m.isMesh) m.geometry.dispose(); });
  own.forEach((m) => m.dispose());
  return url;
}

// the prints need the logo picture and the fonts before a picture is taken
const artReady = Promise.all([logoReady, document.fonts?.ready]).then(() => true);
Object.assign(window, { renderArt, ART_KINDS, artReady });
