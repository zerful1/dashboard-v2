import { startTransition, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Location } from "react-router-dom";
import { savesData } from "@/lib/warmCache";
import { NAV_ITEMS } from "./navItems";

/** How long the open page has to itself before the others are built. */
const AHEAD_MS = 1500;

export interface Panel {
  index: number;
  /** False leaves its place on the strip empty. */
  built: boolean;
  near: boolean;
  open: boolean;
  visit: number;
}

/**
 * Which pages the strip holds. On a phone: the open one, one each side of it, and the rest built but put aside.
 * Every page is built afresh once it has been left, so it opens on today and at its top, as it would from its address.
 */
export function usePanels({ index, placed, wide, today, location }: {
  index: number;
  placed: boolean;
  wide: boolean;
  today: string;
  location: Location;
}): { panels: Panel[]; arrived: () => void } {
  const [ahead, setAhead] = useState(false);
  useEffect(() => {
    if (wide || savesData()) return;
    const timer = setTimeout(() => startTransition(() => setAhead(true)), AHEAD_MS);
    return () => clearTimeout(timer);
  }, [wide]);

  const [visits, setVisits] = useState<readonly number[]>(() => NAV_ITEMS.map(() => 0));
  const afresh = (which: (i: number) => boolean) => setVisits((v) => v.map((n, i) => (which(i) ? n + 1 : n)));

  // The page being left stays on the strip until it is out of sight.
  const [before, setBefore] = useState(index);
  const [leaving, setLeaving] = useState<number | null>(null);
  if (before !== index) {
    setBefore(index);
    setLeaving(before);
  }

  // A link that sends something along (a day, a lift, a sheet to open) needs a page that hasn't started yet.
  const [path, setPath] = useState(location.pathname);
  if (path !== location.pathname) {
    setPath(location.pathname);
    if (location.state !== null || location.search !== "") afresh((i) => NAV_ITEMS[i]!.to === location.pathname);
  }

  // The others were built on yesterday. The open one deals with midnight itself: a workout past it stays one session.
  const [builtOn, setBuiltOn] = useState(today);
  if (builtOn !== today) {
    setBuiltOn(today);
    afresh((i) => i !== index);
  }

  const now = useRef(index);
  const left = useRef(new Set<number>());
  useLayoutEffect(() => {
    if (now.current !== index) left.current.add(now.current);
    now.current = index;
  }, [index]);
  const arrived = useCallback(() => {
    const old = new Set(left.current);
    old.delete(now.current);
    left.current.clear();
    startTransition(() => {
      setLeaving(null);
      if (old.size) setVisits((v) => v.map((n, i) => (old.has(i) ? n + 1 : n)));
    });
  }, []);

  // Its neighbours come out once the page itself has been drawn, or a tap would wait for all three.
  const [settled, setSettled] = useState(index);
  useEffect(() => startTransition(() => setSettled(index)), [index]);
  const panels = NAV_ITEMS.map((_, i): Panel => {
    const open = i === index;
    const near = open || (!wide && (i === leaving || (ahead && Math.abs(i - settled) === 1)));
    return { index: i, built: placed && (near || (ahead && !wide)), near, open, visit: visits[i]! };
  });
  return { panels, arrived };
}
