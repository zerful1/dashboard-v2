import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import { plainKey } from "@/lib/plainKey";
import { clamp } from "./ground";
import { PER_WEEK, type Helm } from "./useHelm";

/** Weeks for each key; ahead is up the screen, as on the map. */
const KEYS: Record<string, number> = { ArrowUp: 1, ArrowDown: -1, PageUp: 4, PageDown: -4, Home: -99, End: 99 };

/** Flying by hand: the scrolling, the keys and the fingers, and the button that stops it and sets it off. */
export function useHands({ scroller, scene, flying, auto, setAuto, at, placed, follow }: Helm, { first, weeks, there, landing }: {
  first: number;
  weeks: number;
  /** It is over today. */
  there: boolean;
  landing: boolean;
}) {
  /** By hand from here on. */
  const fly = (week: number) => {
    const a = at.current;
    a.aim = clamp(week, first, first + weeks);
    // Straight ahead again after a few weeks, or a look aside would stay for the rest of the year.
    if (Math.abs(a.aim - a.turned) > 3) scene.current?.level();
    setAuto(false);
    scene.current?.go(a.aim);
  };
  const press = () => {
    const s = scene.current;
    if (!s) return;
    setAuto(!flying);
    if (flying || !there) return s.cruise(!flying);
    // Up to the flat map, where every week looks the same, and down again at the start.
    s.level();
    s.dive(false, () => {
      s.go(first, true);
      follow(first);
      s.dive(true);
      // It may have been paused on the way up.
      s.cruise(auto.current);
    });
  };

  const onScroll = () => {
    const top = scroller.current!.scrollTop;
    // The browser rounds what it is given.
    if (Math.abs(top - placed.current) < 2) return;
    placed.current = -9;
    fly(first + top / PER_WEEK);
  };
  const onWheel = () => flying && fly(at.current.week);
  const onKeys = (e: KeyboardEvent) => {
    if (landing) return;
    const key = plainKey(e);
    if (key in KEYS) {
      fly(at.current.aim + KEYS[key]!);
      follow(at.current.aim);
    } else if (key === "ArrowLeft" || key === "ArrowRight") turn(key === "ArrowLeft" ? 0.3 : -0.3);
    else if (key === " ") press();
    else return;
    e.preventDefault();
  };

  // Sideways looks about. Up and down belong to the browser's own scrolling, except a mouse's, which has none.
  const finger = useRef<{ id: number; x: number; y: number } | null>(null);
  const turn = (by: number) => {
    at.current.turned = at.current.aim;
    scene.current?.turn(by);
  };
  const drag = {
    onPointerDown: (e: PointerEvent) => {
      finger.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
      // A touch catches it.
      if (flying) fly(at.current.week);
      if (e.pointerType === "mouse") e.currentTarget.setPointerCapture?.(e.pointerId);
    },
    onPointerMove: (e: PointerEvent) => {
      const f = finger.current;
      if (f?.id !== e.pointerId) return;
      turn((f.x - e.clientX) * 0.0042);
      if (e.pointerType === "mouse") scroller.current!.scrollTop -= e.clientY - f.y;
      finger.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    },
    onPointerUp: () => (finger.current = null),
    onPointerCancel: () => (finger.current = null),
  };

  return { press, onScroll, onWheel, onKeys, drag };
}
