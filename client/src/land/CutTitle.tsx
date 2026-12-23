import type { Box } from "./places";
import { useLand } from "./LandProvider";
import { CutName } from "./PlaceName";
import { sizeToFit } from "./letters";

const TRACK = 0.05;
/** From one row's feet to the next, in ems. */
const ROW = 0.86;

/** Words cut out of the land on rows of their own, as large as `width` and `most` allow: the name on the pages outside the app. */
export function CutTitle({ rows, box, width, most }: { rows: readonly string[]; box: Box; width: number; most: number }) {
  const land = useLand();
  const size = Math.min(most, ...rows.map((r) => sizeToFit(r, width, TRACK)));
  return (
    <div aria-hidden="true" className="relative" style={{ height: rows.length * size * ROW }}>
      {rows.map((r, i) => (
        <CutName key={r} name={r} land={land} box={box} size={size} track={TRACK} x={0} base={size * (0.76 + i * ROW)} />
      ))}
    </div>
  );
}
