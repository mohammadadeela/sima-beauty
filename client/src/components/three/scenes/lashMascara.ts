import { Color, Group, Quaternion, Vector3 } from "three";
import { frame, mixView, place, ringPoints, type View } from "../camera";
import { clamp, damp, ease, span } from "../motion";
import { buildMascara, MASC } from "../products/mascara";
import { printLabel } from "../products/print";
import { Stage } from "../stage";
import type { SceneFactory } from "../useProductScene";

/**
 * The mascara close-up, driven by the page scroll (and played backwards when
 * scrolling back up):
 *
 *   0.00 – 0.08  the closed mascara floats over the banner
 *   0.08 – 0.34  the fluted cap unscrews: one and a half turns, rising with the thread
 *   0.34 – 0.82  the cap is drawn out along the tube's axis; the stem slides out
 *                through the wiper and the brush emerges, fibres springing open
 *   0.80 – 1.00  the wand tilts away, presenting the brush; the camera settles
 *
 * Nothing moves while the page is still.
 */

const DEG = Math.PI / 180;
const Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
const UNSCREW_TURNS = 1.5;
const LIFT_FREE = MASC.pitch * UNSCREW_TURNS;   // how far the thread carries the cap while unscrewing
const LIFT_OUT = 7.6;                           // the brush tip clears the wiper with 3 mm to spare
const TILT = 9 * DEG;

export const createLashMascara: SceneFactory<Record<string, never>> = (host) => {
  const stage = new Stage({
    container: host.container, preset: "banner", tint: new Color("#FFB8D4"), fov: 16, onReady: host.ready, onFail: host.fail,
    shadow: { width: 34, depth: 20, far: 7, resolution: 512, opacity: 0.45, darkness: 1.3, blur: 5 },
  });
  const m = buildMascara();
  // the brand printed along the tube, reading from the base towards the cap
  m.tube.add(printLabel({ radius: MASC.R + 0.0015, y0: 0.5, y1: 6.9, center: -6 * DEG, arc: 1.9, run: "along", size: 1.75, shift: -1.1, caption: { text: "VOLUME MASCARA", at: 1.45, height: 0.1 }, ink: "#2D0F24" }));
  document.fonts?.ready.then(() => stage.invalidate()).catch(() => {});
  const rig = new Group();          // the whole product, laid diagonally across the banner
  rig.add(m.tube, m.wand);
  stage.scene.add(rig);

  // the banner itself acts as a wall behind the product: the soft shadow falls on it
  const wall = stage.shadow!;
  wall.mesh.rotation.x = Math.PI / 2;
  wall.setOffset(0.55, 0.9);       // light from the upper left

  let mobile = false;
  const layout = () => {
    mobile = stage.width / Math.max(stage.height, 1) < 2.1;
    const lean = (mobile ? 27 : 21) * DEG;   // steeper on narrow screens, to use their height
    rig.quaternion.setFromAxisAngle(Y, 8 * DEG).multiply(new Quaternion().setFromAxisAngle(Z, -(90 * DEG - lean)));
    rig.updateMatrixWorld(true);
    // turn the light rig with the product, so the strip lights run along the tube like in a real shoot
    stage.scene.environmentRotation.setFromQuaternion(rig.quaternion.clone().invert());
  };

  // scroll → progress: plays while the picture travels from low on the screen (its centre at 85%)
  // to the upper part (35%), so the whole film happens in full view
  let goal = host.reduced ? 1 : 0, shown = goal;
  const measure = () => {
    if (host.reduced) return;
    const r = host.container.getBoundingClientRect(), vh = window.innerHeight;
    goal = clamp((vh * 0.85 - (r.top + r.height / 2)) / (vh * 0.5));
    stage.invalidate();
  };
  window.addEventListener("scroll", measure, { passive: true });
  window.addEventListener("resize", measure);
  stage.onDispose(() => { window.removeEventListener("scroll", measure); window.removeEventListener("resize", measure); });

  // camera framings for "closed" and "fully open", refreshed on resize
  const pointsAt = (lift: number, tilt: number) => {
    rig.updateMatrixWorld(true);
    const wandAxis = Y.clone().applyAxisAngle(Z, tilt);
    const mouth = new Vector3(0, MASC.shoulder + lift, 0);
    const local = [
      ...ringPoints(new Vector3(), Y, MASC.R, 0, MASC.wiperTop),
      ...ringPoints(mouth, wandAxis, MASC.R, 0, MASC.capHeight),
      ...ringPoints(mouth, wandAxis, 0.42, MASC.brushTip, MASC.brushTop),
    ];
    return local.map((p) => p.applyMatrix4(rig.matrixWorld));
  };
  let vClosed: View, vOpen: View;
  stage.onResize = (w, h) => {
    layout();
    const a = w / h, fov = stage.camera.fov * DEG;
    vClosed = frame(pointsAt(0, 0), 6 * DEG, 5 * DEG, fov, a, 0.74, mobile ? 0.8 : 0.74);
    const open = pointsAt(LIFT_OUT + 0.3, TILT);
    vOpen = frame(open, -4 * DEG, 3 * DEG, fov, a, 0.8, mobile ? 0.9 : 0.86);
    // the wall sits just behind the farthest point; the shadow reaches the nearest
    const zs = open.map((q) => q.z), back = Math.min(...zs) - 0.45;
    wall.mesh.position.set(vOpen.target.x, vOpen.target.y, back);
    wall.dirty = true;
    measure();
  };
  stage.onResize(stage.width || 1, stage.height || 1);

  const view: View = { target: new Vector3(), az: 0, el: 0, dist: 1 };
  const spin = new Quaternion(), tilt = new Quaternion();

  stage.update = (dt) => {
    shown = host.reduced ? 1 : damp(shown, goal, 6, dt);
    if (Math.abs(shown - goal) < 0.0004) shown = goal;
    const p = shown;

    const u = ease.mech(span(p, 0.08, 0.34));            // unscrew
    const e = ease.move(span(p, 0.34, 0.82));            // draw out
    const k = ease.settle(span(p, 0.8, 1));               // present
    const lift = LIFT_FREE * u + (LIFT_OUT - LIFT_FREE) * e + 0.3 * k;
    spin.setFromAxisAngle(Y, UNSCREW_TURNS * Math.PI * 2 * u);
    tilt.setFromAxisAngle(Z, TILT * k);
    m.wand.quaternion.copy(tilt).multiply(spin);
    m.wand.position.set(0, MASC.shoulder + lift, 0);
    // where the wiper opening sits along the wand: fibres inside it are squeezed
    m.setOpening(e < 1 ? MASC.wiperTop - MASC.shoulder - lift : -100);

    mixView(vClosed, vOpen, ease.glide(span(p, 0.12, 0.95)), view);
    place(stage.camera, view);
    wall.dirty = true;
    return shown === goal ? "still" : "active";
  };

  return { update() {}, dispose: () => stage.dispose() };
};
