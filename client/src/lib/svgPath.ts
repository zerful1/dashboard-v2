export type Point = [number, number];

/** An SVG path through the points in turn, or nothing for fewer than two, which make no line. */
export const svgPath = (p: Point[]) => (p.length > 1 ? "M" + p.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L") : "");
