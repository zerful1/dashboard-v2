import { useMemo } from "react";
import { useLand } from "./LandProvider";
import { boxOf, type Box } from "./places";
import { drawLetters } from "./draw";
import { RISE, setName, sizeToFit } from "./letters";
import type { Land } from "./field";
import type { Viewport } from "@/hooks/useViewport";

const MARGIN = 20;
/** The size of a desktop page's name; --ts in styles.css is the same sum. */
export const deskNameSize = (view: Viewport) => Math.min(view.w * 0.104, view.h * 0.172, 172);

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
  const left = x - size * 0.055;
  const top = base - size * RISE;
  const lines = useMemo(
    () => (land ? drawLetters(land, set, { x: box.x + left, y: box.y + top }, box.world) : null),
    [land, set, box, left, top],
  );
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
      {lines &&
        set.letters.map((c, i) => (
          <span
            key={i}
            className="absolute top-0 bg-clip-text bg-no-repeat text-transparent"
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
    </div>
  );
}

/** The open page's name, at the top of the page and scrolling with it. */
export function PlaceName({ name, index, view, wide }: { name: string; index: number; view: Viewport; wide: boolean }) {
  const land = useLand();
  const box = useMemo(() => boxOf(index, { ...view, wide }), [index, view, wide]);
  if (wide) {
    const size = deskNameSize(view);
    return <CutName name={name} land={land} box={box} size={size} track={0.05} x={0} base={32 + size * 0.73} />;
  }
  const size = Math.min(sizeToFit(name, view.w - 2 * MARGIN, 0.06), 104);
  return <CutName name={name} land={land} box={box} size={size} track={0.06} x={MARGIN} base={92} />;
}
