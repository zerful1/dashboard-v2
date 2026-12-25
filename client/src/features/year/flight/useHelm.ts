import { useRef, useState } from "react";
import { useMotionSafe } from "@/lib/motion";
import type { Scene } from "./scene";

/** How far a week is to scroll, in px. */
export const PER_WEEK = 84;

/** What the scene, the words over it and the hands on it share: where it is, where it is being taken, and whether it flies by itself. */
export function useHelm(first: number, start: number) {
  const safe = useMotionSafe();
  const scroller = useRef<HTMLDivElement>(null);
  const scene = useRef<Scene | null>(null);
  const [flying, setFlying] = useState(safe);
  const auto = useRef(safe);
  const setAuto = (on: boolean) => {
    auto.current = on;
    setFlying(on);
  };
  /** Where the last frame was, and where it is being taken to by hand. */
  const at = useRef({ week: start, day: -1, aim: start, turned: start, weighed: -9, told: null as boolean | null });
  /** The scroll position set from here, so that it isn't taken for a finger's. */
  const placed = useRef(-9);

  const follow = (week: number) => {
    scroller.current!.scrollTop = placed.current = (week - first) * PER_WEEK;
  };

  return { safe, scroller, scene, flying, auto, setAuto, at, placed, follow };
}

export type Helm = ReturnType<typeof useHelm>;
