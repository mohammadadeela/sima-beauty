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

/**
 * Mounts a live 3D product scene. The scene and three.js are loaded only when
 * the component appears (they are not part of the main bundle), and
 * everything is torn down when it goes away. Returns the container ref and
 * whether the scene is loading, showing, or unavailable (then the caller
 * shows a still picture).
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
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fail = () => {
      if (!alive) return;
      instance.current?.dispose();
      instance.current = null;
      setStatus("failed");
    };
    load().then(
      (create) => {
        if (!alive) return;
        try {
          instance.current = create({ container, reduced, ready: () => { if (alive) setStatus("ready"); }, fail }, latest.current);
        } catch (e) {
          console.warn("[3D] showing a picture instead:", e);
          fail();
        }
      },
      (e) => { console.warn("[3D] could not load:", e); fail(); },
    );
    return () => {
      alive = false;
      instance.current?.dispose();
      instance.current = null;
    };
  }, [load]);

  useEffect(() => { instance.current?.update(props); });

  return { ref, status };
}
