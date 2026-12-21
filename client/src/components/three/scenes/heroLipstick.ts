import { Color, Quaternion, Vector3 } from "three";
import { frame, place, ringPoints, type View } from "../camera";
import { clamp, damp, ease, lerp, span, Spring } from "../motion";
import { buildLipstick, LIP } from "../products/lipstick";
import { printLabel } from "../products/print";
import { Stage } from "../stage";
import type { SceneFactory } from "../useProductScene";

export interface HeroLipstickProps { color: string }

/**
 * The hero lipstick, filmed like a launch commercial.
 *
 *   0.0s  the closed lipstick stands in the studio; the camera eases in
 *   0.6s  the cap is drawn straight up off the casing, along its axis
 *   1.5s  it is carried aside and laid down on its side, next to the lipstick
 *   2.6s  the base is twisted and the bullet rises out of the casing
 *   4.3s  final composition; the camera keeps breathing very slowly
 *
 * Drag turns the lipstick in your fingers (with weight and soft limits) and it
 * settles back to its best angle. The page's shade picker repaints the wax.
 */

const PLUM = new Color("#4A0D33");
const UP = new Vector3(0, 1, 0);
const DEG = Math.PI / 180;

// where everything sits
const REST_YAW = -106 * DEG;                       // turns the slanted face to the camera
const TWIST = 150 * DEG;                           // how far the base turns while the bullet rises
const CAP_HALF = LIP.capHeight / 2;
const CAP_CLOSED = new Vector3(0, LIP.collarTop + 0.004 + CAP_HALF, 0);
const CAP_LIFT = 3.1;                              // clears the bullet with room to spare
const CAP_DOWN = new Vector3(2.4, LIP.R, -1.6);    // lying on its side behind the lipstick, touching the floor
const CAP_AXIS = new Vector3(0.85, 0, 0.53).normalize();
const Q_DOWN = new Quaternion().setFromUnitVectors(UP, CAP_AXIS);

// the reveal, in seconds
const T = { lift: [0.6, 1.5], carry: [1.5, 2.8], turn: [1.6, 2.8], twist: [2.6, 3.8], approach: [0, 1.6], frame: [1.25, 4.3], end: 4.6 } as const;

function cubic(a: Vector3, b: Vector3, c: Vector3, d: Vector3, t: number, out: Vector3) {
  const u = 1 - t;
  return out.set(0, 0, 0).addScaledVector(a, u * u * u).addScaledVector(b, 3 * u * u * t).addScaledVector(c, 3 * u * t * t).addScaledVector(d, t * t * t);
}

const AXIS_Y = new Vector3(0, 1, 0), ORIGIN = new Vector3();
const CLOSED_PTS = ringPoints(ORIGIN, AXIS_Y, LIP.R, 0, LIP.collarTop + LIP.capHeight);
const LIFTED_PTS = ringPoints(ORIGIN, AXIS_Y, LIP.R, 0, LIP.collarTop + LIP.capHeight + CAP_LIFT);
const FINAL_PTS = [...ringPoints(ORIGIN, AXIS_Y, LIP.R, 0, 7.0), new Vector3(0, 9.05, 0), ...ringPoints(CAP_DOWN, CAP_AXIS, LIP.R, -CAP_HALF, CAP_HALF)];

export const createHeroLipstick: SceneFactory<HeroLipstickProps> = (host, props) => {
  const shade = new Color(props.color), want = new Color(props.color);
  const studioTint = () => shade.clone().lerp(PLUM, 0.45);
  const stage = new Stage({
    container: host.container, preset: "hero", tint: studioTint(), fov: 20, onReady: host.ready, onFail: host.fail,
    shadow: { width: 12, depth: 10, far: 4.2, resolution: 512, opacity: 0.85, darkness: 1.55, blur: 3.4 },
  });
  const lip = buildLipstick(props.color);
  // the brand, stamped in gold foil on the base: it turns to face the camera as the base is twisted
  lip.twist.add(printLabel({ radius: LIP.R + 0.0015, y0: 1.2, y1: 3.4, center: -27 * DEG, arc: 1.9, run: "around", size: 1.22, ink: "foil" }));
  stage.scene.add(lip.body, lip.cap);
  document.fonts?.ready.then(() => stage.invalidate()).catch(() => {});
  stage.shadow!.mesh.position.set(1.2, 0, 0.6);

  // camera framings, recomputed when the canvas changes shape
  let views: { start: View; mid: View; end: View } | null = null;
  stage.onResize = (w, h) => {
    const a = w / h, fov = stage.camera.fov * DEG;
    const fill = a < 1.1 ? 0.74 : 0.8;
    const start = frame(CLOSED_PTS, 26 * DEG, 13 * DEG, fov, a, 0.55, 0.5);
    const mid = frame(LIFTED_PTS, 21 * DEG, 11 * DEG, fov, a, 0.84, 0.7);
    const end = frame(FINAL_PTS, 17 * DEG, 8.5 * DEG, fov, a, fill, 0.84);
    views = { start, mid, end };
  };
  stage.onResize(stage.width || 1, stage.height || 1);

  // ── interaction ──
  const yaw = new Spring(0, 7);
  let dragging = false, lastX = 0, lastMove = 0, vel = 0, sinceDrag = 99;
  const pointer = { x: 0, y: 0 }, look = { x: 0, y: 0 };
  const canvas = stage.canvas;
  canvas.style.touchAction = "pan-y";
  canvas.style.cursor = "grab";
  const down = (e: PointerEvent) => {
    dragging = true; lastX = e.clientX; lastMove = performance.now(); vel = 0;
    canvas.setPointerCapture(e.pointerId); canvas.style.cursor = "grabbing"; stage.invalidate();
  };
  const move = (e: PointerEvent) => {
    if (!dragging) return;
    const now = performance.now(), dx = e.clientX - lastX, dts = Math.max((now - lastMove) / 1000, 1 / 240);
    lastX = e.clientX; lastMove = now;
    const turn = (dx / Math.max(stage.width, 200)) * Math.PI * 1.6;
    // soft limits: turning gets heavier past 80 degrees, stops at 110
    const over = Math.max(0, Math.abs(yaw.value) - 80 * DEG) / (30 * DEG);
    const resist = Math.sign(turn) === Math.sign(yaw.value) ? Math.max(0, 1 - over) : 1;
    yaw.value = clamp(yaw.value + turn * resist, -110 * DEG, 110 * DEG);
    vel = lerp(vel, (turn * resist) / dts, 0.5);
    stage.invalidate();
  };
  const up = (e: PointerEvent) => {
    if (!dragging) return;
    dragging = false; sinceDrag = 0; canvas.style.cursor = "grab";
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    if (performance.now() - lastMove > 90) vel = 0;
  };
  const hover = (e: PointerEvent) => {
    pointer.x = clamp((e.clientX / window.innerWidth) * 2 - 1, -1, 1);
    pointer.y = clamp((e.clientY / window.innerHeight) * 2 - 1, -1, 1);
    stage.invalidate();
  };
  const scrolled = () => stage.invalidate();
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  if (!host.reduced) window.addEventListener("pointermove", hover, { passive: true });
  window.addEventListener("scroll", scrolled, { passive: true });
  stage.onDispose(() => {
    canvas.removeEventListener("pointerdown", down); canvas.removeEventListener("pointermove", move);
    canvas.removeEventListener("pointerup", up); canvas.removeEventListener("pointercancel", up);
    window.removeEventListener("pointermove", hover); window.removeEventListener("scroll", scrolled);
  });

  // ── the film ──
  const center = new Vector3(), q = new Quaternion(), tmp = new Vector3();
  const p0 = CAP_CLOSED.clone().add(new Vector3(0, CAP_LIFT, 0));
  // carried high and sideways first, then lowered: never closer than 4 mm to the lipstick
  const c1 = p0.clone().add(new Vector3(2.4, 0.5, -1.5)), c2 = CAP_DOWN.clone().add(new Vector3(0.3, 7.0, 0));
  let tintAge = 0, tintDirty = false, lastYaw = 0;

  const view = (out: View, t: number) => {
    const v = views!;
    const a = host.reduced ? 1 : ease.glide(span(t, T.approach[0], T.approach[1]));
    const f = host.reduced ? 1 : ease.glide(span(t, T.frame[0], T.frame[1]));
    const mixv = (k: keyof Omit<View, "target">) => lerp(lerp(v.start[k], v.mid[k], a), v.end[k], f);
    out.target.copy(v.start.target).lerp(v.mid.target, a).lerp(v.end.target, f);
    out.az = mixv("az"); out.el = mixv("el"); out.dist = mixv("dist");
    return out;
  };
  const cur: View = { target: new Vector3(), az: 0, el: 0, dist: 1 };

  stage.update = (dt, time) => {
    const t = host.reduced ? 99 : time;
    let busy = t < T.end;

    // cap: straight up along the axis, then carried and laid on its side
    const lift = ease.move(span(t, T.lift[0], T.lift[1]));
    const carry = ease.move(span(t, T.carry[0], T.carry[1]));
    const turn = ease.move(span(t, T.turn[0], T.turn[1]));
    if (carry <= 0) center.copy(CAP_CLOSED).addScaledVector(UP, CAP_LIFT * lift);
    else cubic(p0, c1, c2, CAP_DOWN, carry, center);
    q.identity().slerp(Q_DOWN, turn);
    lip.cap.quaternion.copy(q);
    lip.cap.position.copy(center).sub(tmp.set(0, CAP_HALF, 0).applyQuaternion(q));

    // twist-up
    const tw = ease.mech(span(t, T.twist[0], T.twist[1]));
    lip.setExtension(tw);
    lip.twist.rotation.y = TWIST * tw;

    // turning by hand, with weight; drifts home after a pause
    if (!dragging) {
      sinceDrag += dt;
      if (Math.abs(vel) > 1e-3) { yaw.value = clamp(yaw.value + vel * dt, -110 * DEG, 110 * DEG); vel *= Math.exp(-4.5 * dt); busy = true; }
      else if (sinceDrag > 2.6) yaw.step(0, dt);
      if (Math.abs(yaw.value) > 1e-4 || Math.abs(yaw.velocity) > 1e-4) busy = true;
    } else busy = true;
    lip.body.rotation.y = REST_YAW + yaw.value;

    // shade: the wax and the studio walls follow the page's colour
    if (Math.abs(shade.r - want.r) + Math.abs(shade.g - want.g) + Math.abs(shade.b - want.b) > 0.002) {
      shade.lerp(want, 1 - Math.exp(-9 * dt));
      lip.setShade(shade);
      tintDirty = true; busy = true;
    } else if (!shade.equals(want)) { shade.copy(want); lip.setShade(shade); tintDirty = true; }
    tintAge += dt;
    // (re-baking the studio is the costly part, so a phone does it once, when the shade has arrived)
    if (tintDirty && ((!stage.mobile && tintAge > 0.09) || shade.equals(want))) { stage.setTint(studioTint()); tintAge = 0; tintDirty = !shade.equals(want); }

    // camera: the reveal framing, a slow breath, the pointer, and the page scroll
    view(cur, t);
    if (!host.reduced) {
      look.x = damp(look.x, pointer.x, 3, dt); look.y = damp(look.y, pointer.y, 3, dt);
      if (Math.abs(look.x - pointer.x) + Math.abs(look.y - pointer.y) > 1e-3) busy = true;
      const breath = ease.smooth(span(t, T.frame[1], T.frame[1] + 2));
      cur.az += breath * 2.2 * DEG * Math.sin(((t - T.frame[1]) * Math.PI * 2) / 12) - look.x * 2.6 * DEG;
      cur.el += breath * 0.7 * DEG * Math.sin(((t - T.frame[1]) * Math.PI * 2) / 8.5) + look.y * 1.3 * DEG;
      const s = clamp(window.scrollY / 700);
      cur.el += s * 5 * DEG; cur.az -= s * 3 * DEG;
    }
    place(stage.camera, cur);

    if (t < T.end || Math.abs(lip.body.rotation.y - lastYaw) > 1e-4) stage.shadow!.dirty = true;
    lastYaw = lip.body.rotation.y;
    return busy ? "active" : host.reduced ? "still" : "idle";
  };

  return {
    update(p) {
      if (p.color === props.color) return;
      props = p;
      want.set(p.color);
      stage.invalidate();
    },
    dispose: () => stage.dispose(),
  };
};
