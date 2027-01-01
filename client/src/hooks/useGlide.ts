import { useLayoutEffect, useRef, type RefObject } from "react";
import { useMotionSafe } from "@/lib/motion";

type Place = { x: number; y: number; h: number };
const MOVE = { duration: 320, easing: "cubic-bezier(.2,.8,.2,1)" } as const;

/** The blocks still on their way: measured now, they would be somewhere in between. */
export const gliding = (host: HTMLElement): Animation[] =>
  (host.getAnimations?.({ subtree: true }) ?? []).filter((a) => {
    const on = a.effect instanceof KeyframeEffect ? a.effect.target : null;
    return on instanceof HTMLElement && on.dataset.glide !== undefined;
  });

/** When `key` changes, everything marked `data-glide` moves from where it was to where it is, and what's new rises in. */
export function useGlide(host: RefObject<HTMLElement | null>, key: string): void {
  const safe = useMotionSafe();
  const last = useRef<{ key: string; places: Map<string, Place> } | null>(null);
  // Every commit, so the places are always the ones just left.
  useLayoutEffect(() => {
    const el = host.current;
    if (!el) return;
    const at = el.getBoundingClientRect();
    const was = last.current;
    // Where they are going is known already.
    if (was?.key === key && gliding(el).length) return;
    const places = new Map<string, Place>();
    el.querySelectorAll<HTMLElement>("[data-glide]").forEach((e) => {
      const r = e.getBoundingClientRect();
      const name = e.dataset.glide!;
      const now = { x: r.left - at.left, y: r.top - at.top, h: r.height };
      places.set(name, now);
      if (!was || was.key === key || !safe || !r.height) return;
      const old = was.places.get(name);
      if (old) {
        e.style.transformOrigin = "0 0";
        e.animate([{ transform: `translate(${old.x - now.x}px,${old.y - now.y}px) scale(${old.h / now.h})` }, { transform: "none" }], MOVE);
      } else {
        e.animate([{ opacity: 0, transform: "translateY(14px)" }, { opacity: 1, transform: "none" }], { ...MOVE, duration: 240, delay: 80, fill: "backwards" });
      }
    });
    last.current = { key, places };
  });
}
