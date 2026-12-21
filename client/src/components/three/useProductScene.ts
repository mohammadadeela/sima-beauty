import { useEffect, useRef, useState } from "react";

/** What a scene gets from the page. */
export interface SceneHost {
  /** the element to draw into (the scene adds its own canvas) */
  container: HTMLDivElement;
  /** the visitor asked for less motion */
  reduced: boolean;
  /** the first frame is on screen */
  ready(): void;
  /** WebGL is unavailable or was lost: show a picture instead */
  fail(): void;
}

export interface SceneInstance<P> {
  update(props: P): void;
  dispose(): void;
}

export type SceneFactory<P> = (host: SceneHost, props: P) => SceneInstance<P>;

let webgl2: boolean | null = null;
/** Checked once per page: devices without WebGL 2 never download three.js and see pictures instead. */
function canRender3D() {
  if (webgl2 === null) {
    try {
      const gl = document.createElement("canvas").getContext("webgl2");
      webgl2 = !!gl;
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    } catch {
      webgl2 = false;
    }
  }
  return webgl2;
}

/** Runs `fn` when the browser has a quiet moment (or after `timeout` ms at the latest). */
function whenIdle(fn: () => void, timeout: number): () => void {
  const w = window as any;
  if (typeof w.requestIdleCallback === "function") {
    const id = w.requestIdleCallback(fn, { timeout });
    return () => w.cancelIdleCallback(id);
  }
  const id = window.setTimeout(fn, 120);
  return () => window.clearTimeout(id);
}

/**
 * Mounts a live 3D product scene. The scene and three.js are loaded only when
 * the component comes near the screen (they are not part of the main bundle),
 * and only once the page has finished loading and the browser is free, so
 * building a scene never holds up the first paint or a scroll. Everything is
 * torn down when it goes away. Returns the container ref and whether the scene
 * is loading, showing, or unavailable (then the caller shows a still picture).
 */
export function useProductScene<P>(load: () => Promise<SceneFactory<P>>, props: P) {
  const ref = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const instance = useRef<SceneInstance<P> | null>(null);
  const latest = useRef(props);
  latest.current = props;

  useEffect(() => {
    const container = ref.current;
    if (!container) return;
    if (!canRender3D()) { setStatus("failed"); return; }
    let alive = true;
    let cancelIdle: (() => void) | null = null;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fail = () => {
      if (!alive) return;
      instance.current?.dispose();
      instance.current = null;
      setStatus("failed");
    };
    const start = () => {
      if (!alive) return;
      load().then(
        (create) => {
          if (!alive) return;
          // build it in a quiet moment too (three.js may have just been downloaded)
          cancelIdle = whenIdle(() => {
            if (!alive) return;
            try {
              instance.current = create({ container, reduced, ready: () => { if (alive) setStatus("ready"); }, fail }, latest.current);
            } catch (e) {
              console.warn("[3D] showing a picture instead:", e);
              fail();
            }
          }, 1200);
        },
        (e) => { console.warn("[3D] could not load:", e); fail(); },
      );
    };
    const afterLoad = () => { cancelIdle = whenIdle(start, 1500); };
    // start once the scene is about a screen away, and the page itself has loaded
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      if (document.readyState === "complete") afterLoad();
      else window.addEventListener("load", afterLoad, { once: true });
    }, { rootMargin: "100% 0px" });
    io.observe(container);
    return () => {
      alive = false;
      io.disconnect();
      window.removeEventListener("load", afterLoad);
      cancelIdle?.();
      instance.current?.dispose();
      instance.current = null;
    };
  }, [load]);

  useEffect(() => { instance.current?.update(props); });

  return { ref, status };
}
