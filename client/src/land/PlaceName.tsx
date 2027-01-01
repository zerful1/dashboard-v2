import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { NAV_ITEMS } from "@/layout/navItems";
import { useMotionSafe } from "@/lib/motion";
import { useLand } from "./LandProvider";
import { boxOf, type Box } from "./places";
import { drawLetters, type NameLines } from "./draw";
import { RISE, setName, sizeToFit } from "./letters";
import type { Land } from "./field";
import type { Viewport } from "@/hooks/useViewport";

const MARGIN = 20;
/** The size of a desktop page's name; --ts in styles.css is the same sum. */
export const deskNameSize = (view: Viewport) => Math.min(view.w * 0.104, view.h * 0.172, 172);
/** A phone on its side, as `sideways` in styles.css has it: too low for a name or a figure at its full size. */
export const isSideways = (view: Viewport) => view.h < 500 && view.w > view.h;
/** Whether a desktop window has as little height as the `short` styles in styles.css are for. */
export const isShort = (view: Viewport) => view.h <= 820;
/** A small laptop's (`low` there). */
export const isLow = (view: Viewport) => view.h <= 720;

/** The seven names at two screen sizes; past it the oldest goes. */
const MOST = 16;
const drawn = new WeakMap<Land, Map<string, NameLines | null>>();

/** A name's lines, drawn once per land and size: drawing them on every visit held up each page change. */
function linesFor(land: Land, name: string, size: number, track: number, box: Box, left: number, top: number): NameLines | null {
  const key = [name, size, track, box.x + left, box.y + top, box.world.w, box.world.h].join();
  const kept = drawn.get(land) ?? new Map<string, NameLines | null>();
  drawn.set(land, kept);
  const had = kept.get(key);
  if (had !== undefined) return had;
  const lines = drawLetters(land, setName(name, size, track), { x: box.x + left, y: box.y + top }, box.world);
  kept.set(key, lines);
  if (kept.size > MOST) {
    const [oldest, old] = kept.entries().next().value!;
    void old?.made.then(() => old.url && URL.revokeObjectURL(old.url));
    kept.delete(oldest);
  }
  return lines;
}

/** Draws again once a name's picture is made, and gives the lines it came for. A name drawn ahead has its picture already.
 *  What was drawn decides, not what is there by the time the effect runs: Safari often makes the picture in between. */
function useLate(lines: NameLines | null): NameLines | null {
  const [late, setLate] = useState<NameLines | null>(null);
  const drawn = !!lines?.url;
  useEffect(() => {
    if (!lines || drawn) return;
    let here = true;
    void lines.made.then(() => here && setLate(lines));
    return () => {
      here = false;
    };
  }, [lines, drawn]);
  return late;
}

/** Where a name's box starts, from where the name itself starts and stands. */
const cornerOf = (size: number, x: number, base: number) => ({ left: x - size * 0.055, top: base - size * RISE });

/** A name cut out of the land: real letters, filled with a closer survey of the ground they stand on. */
export function CutName({ name, land, box, size, track, x, base }: {
  name: string;
  land: Land | null;
  box: Box;
  size: number;
  track: number;
  /** Where the name starts and stands, from the page's corner. */
  x: number;
  base: number;
}) {
  const set = useMemo(() => setName(name, size, track), [name, size, track]);
  const { left, top } = cornerOf(size, x, base);
  const lines = useMemo(
    () => (land ? linesFor(land, name, size, track, box, left, top) : null),
    [land, name, size, track, box, left, top],
  );
  const late = useLate(lines);
  const safe = useMotionSafe();
  const filled = useRef<HTMLSpanElement>(null);
  // It comes a moment after its page, so it fades in as the land does.
  useLayoutEffect(() => {
    if (late && safe) filled.current?.animate?.([{ opacity: 0 }, { opacity: 1 }], 200);
  }, [late, safe]);
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute leading-none font-black whitespace-pre select-none [-webkit-text-stroke:0]"
      style={{ left, top, width: set.width, height: size, fontSize: size, fontStretch: "125%" }}
    >
      {set.letters.map((c, i) => (
        <span key={`edge${i}`} className="cut-edge absolute top-0" style={{ left: set.xs[i] }}>
          {c}
        </span>
      ))}
      {lines?.url && (
        <span ref={filled}>
          {set.letters.map((c, i) => (
            <span
              key={i}
              className="absolute top-0 bg-clip-text bg-no-repeat text-transparent forced-colors:hidden"
              style={{
                left: set.xs[i],
                backgroundImage: `url(${lines.url})`,
                backgroundSize: `${set.width + 8}px ${lines.h}px`,
                backgroundPosition: `${-set.xs[i]!}px ${lines.top}px`,
              }}
            >
              {c}
            </span>
          ))}
        </span>
      )}
    </div>
  );
}

/** A page name's size and place, the same for the page itself and for drawing it ahead. */
function placed(name: string, view: Viewport, wide: boolean) {
  if (wide) {
    const size = deskNameSize(view);
    return { size, track: 0.05, x: 0, base: 32 + size * 0.73 };
  }
  // Half as high on a phone on its side, where it took a quarter of the screen.
  const flat = isSideways(view);
  return { size: Math.min(sizeToFit(name, view.w - 2 * MARGIN, 0.06), flat ? 52 : 104), track: 0.06, x: MARGIN, base: flat ? 52 : 92 };
}

/** How long the open page has to itself, and the rest between two names. */
const AHEAD_MS = 1500;
const REST_MS = 120;

/** Draws the other pages' names while nothing is happening, one at a time, so a first visit needn't wait for its own. */
export function useNamesAhead(view: Viewport, wide: boolean): void {
  const land = useLand();
  useEffect(() => {
    if (!land) return;
    let i = 0;
    const next = () => {
      const { label } = NAV_ITEMS[i]!;
      const { size, track, x, base } = placed(label, view, wide);
      const { left, top } = cornerOf(size, x, base);
      linesFor(land, label, size, track, boxOf(i, { ...view, wide }), left, top);
      if (++i < NAV_ITEMS.length) timer = setTimeout(next, REST_MS);
    };
    let timer = setTimeout(next, AHEAD_MS);
    return () => clearTimeout(timer);
  }, [land, view, wide]);
}

/** The open page's name, at the top of the page and scrolling with it. */
export function PlaceName({ name, index, view, wide }: { name: string; index: number; view: Viewport; wide: boolean }) {
  const land = useLand();
  const box = useMemo(() => boxOf(index, { ...view, wide }), [index, view, wide]);
  useNamesAhead(view, wide);
  return <CutName name={name} land={land} box={box} {...placed(name, view, wide)} />;
}
