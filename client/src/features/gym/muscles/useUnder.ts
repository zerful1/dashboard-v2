import { useState, type PointerEvent } from "react";
import type { Muscle } from "@dashboard/shared";

/** The muscle a mouse is on, whether on its shape or on a word or number marked `data-muscle`, and what the box round them all needs to know it. */
export function useUnder() {
  const [under, setUnder] = useState<Muscle | null>(null);
  const onPointerOver = (e: PointerEvent) => {
    if (e.pointerType === "mouse") setUnder(((e.target as Element).closest<HTMLElement | SVGElement>("[data-muscle]")?.dataset.muscle as Muscle | undefined) ?? null);
  };
  return { under, over: { onPointerOver, onPointerLeave: () => setUnder(null) } };
}
