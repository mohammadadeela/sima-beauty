import { Color, Raycaster, Vector2, Vector3 } from "three";
import { frame, place, ringPoints, type View } from "../camera";
import { clamp, damp, ease, span } from "../motion";
import { buildCompact, COMPACT } from "../products/compact";
import { Stage } from "../stage";
import type { SceneFactory } from "../useProductScene";

export interface CompactShade { id: string; name: string; hex: string }
export interface ShadeCompactProps {
  shades: CompactShade[];
  active: string;
  onPick: (id: string) => void;
  /** where the shade name should sit (centre of the mirror), in canvas pixels */
  onLabel?: (x: number, y: number, opacity: number) => void;
}

/**
 * The shade-finder compact. When it first comes into view the clasp is
 * pressed and the lid swings open on its hinge, slowing to a stop like a
 * damped spring hinge. The mirror is a real reflection of the powder below it.
 * Tap a wedge of powder to choose a colour family; it rises slightly in its pan.
 */

const DEG = Math.PI / 180;
const OPEN = 102 * DEG;
const T = { press: [0.45, 0.62], swing: [0.62, 2.15] } as const;

export const createShadeCompact: SceneFactory<ShadeCompactProps> = (host, initial) => {
  let props = initial;
  const stage = new Stage({
    container: host.container, preset: "night", tint: new Color("#5A1A45"), fov: 26, onReady: host.ready, onFail: host.fail,
    shadow: { width: 11, depth: 11, far: 2.6, resolution: 512, opacity: 0.75, darkness: 1.5, blur: 3.2 },
  });
  const model = buildCompact(initial.shades.map((s) => s.hex), {
    mirrorSize: stage.mobile ? 384 : 640, multisample: stage.mobile ? 0 : 4, env: () => stage.studio.texture,
  });
  stage.scene.add(model.root);
  stage.shadowHide = [model.mirror];
  stage.onDispose(() => model.mirror.dispose());

  // framing: the open compact, seen from the front and above
  let view: View;
  const openPoints = () => {
    const lidAxis = new Vector3(0, Math.cos(OPEN), -Math.sin(OPEN)).normalize();  // lid normal when open
    const hinge = new Vector3(0, COMPACT.rim, COMPACT.hingeZ);
    const centre = hinge.clone().add(new Vector3(0, Math.sin(OPEN), Math.cos(OPEN)).multiplyScalar(-COMPACT.hingeZ));
    return [...ringPoints(new Vector3(), new Vector3(0, 1, 0), COMPACT.R, 0, COMPACT.rim), ...ringPoints(centre, lidAxis, COMPACT.R, 0, 0.5)];
  };
  stage.onResize = (w, h) => { view = frame(openPoints(), -13 * DEG, 36 * DEG, stage.camera.fov * DEG, w / h, 0.86, 0.9); };
  stage.onResize(stage.width || 1, stage.height || 1);

  // ── picking ──
  const ray = new Raycaster(), ndc = new Vector2();
  let hovered = -1;
  const pick = (e: { clientX: number; clientY: number }) => {
    const r = stage.canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, stage.camera);
    const hit = ray.intersectObjects(model.wedges, false)[0];
    return hit ? (hit.object.userData.index as number) : -1;
  };
  const move = (e: PointerEvent) => {
    if (e.pointerType === "touch") return;
    const i = pick(e);
    if (i !== hovered) { hovered = i; stage.canvas.style.cursor = i >= 0 ? "pointer" : "default"; stage.invalidate(); }
  };
  const leave = () => { hovered = -1; stage.invalidate(); };
  const click = (e: MouseEvent) => { const i = pick(e); if (i >= 0 && props.shades[i]) props.onPick(props.shades[i].id); };
  stage.canvas.addEventListener("pointermove", move);
  stage.canvas.addEventListener("pointerleave", leave);
  stage.canvas.addEventListener("click", click);
  stage.onDispose(() => {
    stage.canvas.removeEventListener("pointermove", move);
    stage.canvas.removeEventListener("pointerleave", leave);
    stage.canvas.removeEventListener("click", click);
  });

  const lift = model.wedges.map(() => 0);
  const centre = new Vector3();

  stage.update = (dt, time) => {
    const t = host.reduced ? 99 : time;
    let busy = t < T.swing[1] + 0.1;

    // the clasp is pressed, the lid pops, then swings open and slows to a stop
    const press = span(t, T.press[0], T.press[1]);
    const pressDepth = Math.sin(Math.PI * press) * 0.05;
    model.button.position.z = COMPACT.R - 0.04 - pressDepth;
    const pop = ease.smooth(press) * 3 * DEG;
    const swing = ease.settle(span(t, T.swing[0], T.swing[1]));
    const angle = pop + (OPEN - pop) * swing;
    model.lid.rotation.x = -angle;

    // wedges: the chosen one sits a touch higher, the hovered one rises a little
    const activeIndex = props.shades.findIndex((s) => s.id === props.active);
    model.wedges.forEach((w, i) => {
      const goal = i === activeIndex ? 0.09 : i === hovered ? 0.05 : 0;
      lift[i] = damp(lift[i], goal, 14, dt);
      if (Math.abs(lift[i] - goal) > 1e-4) busy = true; else lift[i] = goal;
      w.position.y = COMPACT.panFloor + lift[i];
    });

    place(stage.camera, view);
    stage.shadow!.dirty = busy || stage.shadow!.dirty;

    // keep the shade name on the centre of the mirror
    if (props.onLabel) {
      model.lid.updateWorldMatrix(true, true);
      centre.set(0, -0.02, -COMPACT.hingeZ).applyMatrix4(model.lid.matrixWorld).project(stage.camera);
      const op = clamp((angle - 70 * DEG) / (25 * DEG));
      props.onLabel((centre.x * 0.5 + 0.5) * stage.width, (0.5 - centre.y * 0.5) * stage.height, op);
    }
    return busy ? "active" : "still";
  };

  return {
    update(p) {
      const recolour = p.shades !== props.shades;
      props = p;
      if (recolour) p.shades.forEach((s, i) => { if (model.wedges[i]) model.setWedgeColor(i, new Color(s.hex)); });
      stage.invalidate();
    },
    dispose: () => stage.dispose(),
  };
};
