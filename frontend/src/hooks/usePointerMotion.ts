import { useEffect, type RefObject } from "react";

const SMOOTHING_MS = 140;
const SETTLED = 0.001;

/**
 * Moves the artwork of a page with the mouse. Inside `rootRef`,
 * `data-depth="18"` shifts an element up to 18 px (a negative number moves against the mouse).
 * Pass a `layoutKey` when the page can swap its artwork, so the new layers are picked up.
 * It writes only `transform`, so it combines with the CSS animations, which use translate and scale.
 */
export function usePointerMotion(rootRef: RefObject<HTMLElement | null>, layoutKey?: string): void {
  useEffect(() => {
    const root = rootRef.current;
    if (!root || window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return;

    const layers = Array.from(root.querySelectorAll<HTMLElement>("[data-depth]"));
    // Position from the middle of the window, from -1 to 1
    const target = { x: 0, y: 0 };
    const current = { x: 0, y: 0 };
    let frame = 0;
    let lastTime = 0;

    const draw = () => {
      for (const layer of layers) {
        const depth = Number(layer.dataset.depth);
        layer.style.transform = `translate3d(${current.x * depth}px, ${current.y * depth}px, 0)`;
      }
    };

    const tick = (time: number) => {
      // A frame can carry an earlier time than the mouse event that asked for it
      const elapsed = Math.max(0, Math.min(time - lastTime, 50));
      lastTime = time;
      const step = 1 - Math.exp(-elapsed / SMOOTHING_MS);
      current.x += (target.x - current.x) * step;
      current.y += (target.y - current.y) * step;
      const isSettled =
        Math.abs(target.x - current.x) < SETTLED && Math.abs(target.y - current.y) < SETTLED;
      draw();
      frame = isSettled ? 0 : requestAnimationFrame(tick);
    };
    const start = () => {
      if (frame) return;
      lastTime = performance.now();
      frame = requestAnimationFrame(tick);
    };

    const handleMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      target.x = (event.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
      target.y = (event.clientY / Math.max(window.innerHeight, 1)) * 2 - 1;
      start();
    };
    const handleLeave = () => {
      target.x = 0;
      target.y = 0;
      start();
    };

    window.addEventListener("pointermove", handleMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", handleLeave);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", handleMove);
      document.documentElement.removeEventListener("pointerleave", handleLeave);
    };
  }, [rootRef, layoutKey]);
}
