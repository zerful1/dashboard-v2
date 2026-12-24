import { fileURLToPath } from "node:url";
import { heightAt, LAND_WEEKS, landFrom } from "../src/land/field";
import { cell, sample } from "../src/land/contour";
import { RISE, setName, sizeToFit } from "../src/land/letters";
import { ringedWorld } from "./logo.mjs";

/**
 * Writes the page behind public/og.png, the picture a shared link shows (index.html's og:image): the name cut out of
 * the same stand-in land as the sign-in page, with the logo's ringed world above it. Rendered at exactly 1200 × 630, from the repository root:
 *
 *   npx tsx client/scripts/og-image.mts > og.html
 *   npx playwright screenshot --browser webkit --viewport-size "1200, 630" og.html client/public/og.png
 *
 * Then delete og.html. The PNG is committed, like the icons from generate-icons.mjs.
 */

const [W, H, M] = [1200, 630, 64];
/** Where the picture stands in the country, and that country's size: places.ts's desktop figures. */
const AT = { x: 1200, y: 480 };
const WORLD = { w: 3024, h: 2970 };
const FONT = new URL("../../node_modules/@fontsource-variable/mona-sans/files/mona-sans-latin-wdth-normal.woff2", import.meta.url);

const land = landFrom([], "2026-01-05");
const ground = (x: number, y: number) =>
  heightAt(land, ((AT.x + x) / WORLD.w) * 7 - 0.5, LAND_WEEKS - 0.5 - ((AT.y + y) / WORLD.h) * LAND_WEEKS);

/** The contours of one rectangle, as one path for each kind of line. */
function contours(x0: number, y0: number, w: number, h: number, s: number, interval: number | null, kind: (n: number) => string) {
  const grid = sample(Math.ceil(w / s), Math.ceil(h / s), (x, y) => ground(x0 + x * s, y0 + y * s));
  if (interval === null) {
    // A letter's own spacing, from how steep its ground is, so none goes solid or blank.
    const slopes: number[] = [];
    for (let y = 0; y < grid.ny; y++)
      for (let x = 0; x < grid.nx; x++) {
        const o = y * (grid.nx + 1) + x;
        slopes.push(Math.hypot(grid.g[o + 1]! - grid.g[o]!, grid.g[o + grid.nx + 1]! - grid.g[o]!) / s);
      }
    interval = Math.max(1e-5, slopes.sort((a, b) => a - b)[Math.floor(slopes.length * 0.7)]! * 5);
  }
  const paths: Record<string, string> = {};
  const px = (v: number, from: number) => (from + v * s).toFixed(1);
  for (let y = 0; y < grid.ny; y++)
    for (let x = 0; x < grid.nx; x++)
      cell(grid, x, y, interval, (n, a, b, c, d) => {
        paths[kind(n)] = `${paths[kind(n)] ?? ""}M${px(a, x0)} ${px(b, y0)}L${px(c, x0)} ${px(d, y0)}`;
      });
  return paths;
}
const stroked = (paths: Record<string, string>, width: number) =>
  Object.entries(paths).map(([ink, d]) => `<path d="${d}" fill="none" stroke="${ink}" stroke-width="${width}" stroke-linecap="round"/>`).join("");

const ROWS = ["DASH", "BOARD"];
const TRACK = 0.05;
const size = Math.min(236, ...ROWS.map((r) => sizeToFit(r, W - 2 * M, TRACK)));
const letters = ROWS.flatMap((row, r) => {
  const set = setName(row, size, TRACK);
  const base = 226 + r * size * 0.86;
  return set.letters.map((c, i) => ({ c, x: M - size * 0.055 + set.xs[i]!, base, w: (set.xs[i + 1] ?? set.width) - set.xs[i]! }));
});
const text = (l: (typeof letters)[number], more: string) => `<text x="${l.x}" y="${l.base}" ${more}>${l.c}</text>`;

const back = contours(0, 0, W, H, 6, land.step / 2, (n) => (n % 20 === 0 ? "#8a8a8a" : n % 2 === 0 ? "#555555" : "#2b2b2b"));
const name = letters.map((l, i) => {
  const top = l.base - size * RISE;
  return `<clipPath id="l${i}">${text(l, "")}</clipPath><g clip-path="url(#l${i})">${stroked(contours(l.x, top, l.w, size, 3, null, () => "#ffffff"), 2.4)}</g>`;
});

/** The logo's ringed world in the empty corner, on ground cleared of contours. */
const world = `<g transform="translate(1040 116) scale(0.42)"><ellipse rx="372" ry="244" transform="rotate(-27)" fill="#000"/>${ringedWorld(0, 0, 172)}</g>`;

console.log(`<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: Mona; src: url("file://${fileURLToPath(FONT).replace(/\\/g, "/").replace(/^(?!\/)/, "/")}"); font-weight: 200 900; font-stretch: 75% 125%; }
html, body { margin: 0; background: #000; overflow: hidden; }
svg { display: block; font-family: Mona; }
.name { font-size: ${size}px; font-weight: 900; font-stretch: 125%; }
</style><svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
${stroked(back, 1.3)}
<g class="name" fill="#000" stroke="#000" stroke-width="84" stroke-linejoin="round">${letters.map((l) => text(l, "")).join("")}</g>
<g class="name" fill="#000" stroke="#8a8a8a" stroke-width="4" paint-order="stroke">${letters.map((l) => text(l, "")).join("")}</g>
<g class="name">${name.join("")}</g>
${world}
<text x="${M}" y="560" style="font-size:44px;font-weight:500" fill="#fff" stroke="#000" stroke-width="26" stroke-linejoin="round" paint-order="stroke">Track your training, food and habits</text>
</svg>`);
