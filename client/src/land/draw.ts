import { LAND_WEEKS, heightAt, type Land } from "./field";
import { cell, sample } from "./contour";
import { GAP_X, GAP_Y, type Box } from "./places";
import { RISE, type Setting } from "./letters";

/** The land's greys, darkest first: the raised, edge, dim and muted tokens. A canvas can't read a class. */
export const [FAINT, LOW, MID, HIGH] = ["#1c1c1c", "#333333", "#555555", "#8a8a8a"] as const;
export const FONT = "'Mona Sans Variable', sans-serif";
/** Every tenth line is heavy. Drawing at half the step gives the open ground its extra fine lines. */
const HEAVY = 10;

export interface Size {
  w: number;
  h: number;
}

/** The height under a point of the country. North is this week, west is Monday. */
const groundOf = (land: Land, world: Size) => (x: number, y: number) =>
  heightAt(land, (x / world.w) * 7 - 0.5, LAND_WEEKS - 0.5 - (y / world.h) * LAND_WEEKS);

/** A canvas of its own size in CSS px, or null where there is none (jsdom). */
export function sheet(w: number, h: number, scale: number): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext?.("2d");
  if (!ctx) return null;
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  ctx.scale(scale, scale);
  ctx.lineCap = "round";
  return [canvas, ctx];
}

export type Lines = number[]; // x1, y1, x2, y2, …
export function stroke(ctx: CanvasRenderingContext2D, lines: Lines, colour: string, width: number): void {
  ctx.beginPath();
  for (let i = 0; i < lines.length; i += 4) {
    ctx.moveTo(lines[i]!, lines[i + 1]!);
    ctx.lineTo(lines[i + 2]!, lines[i + 3]!);
  }
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.stroke();
}

/** Which way a piece of line runs, as words are written along it: never upside down. */
export function turnOf(l: readonly number[]): number {
  const turn = Math.atan2(l[3]! - l[1]!, l[2]! - l[0]!);
  return turn > Math.PI / 2 ? turn - Math.PI : turn < -Math.PI / 2 ? turn + Math.PI : turn;
}

/** A weight written along its own line, on a patch of black. */
export function writeKilos(ctx: CanvasRenderingContext2D, kg: number, l: readonly number[], size = 12, places = 1): void {
  ctx.save();
  ctx.translate(l[0]!, l[1]!);
  ctx.rotate(turnOf(l));
  ctx.fillStyle = "#000000";
  ctx.fillRect(-1.4 * size, -0.65 * size, 2.8 * size, 1.3 * size);
  ctx.fillStyle = HIGH;
  ctx.font = `500 ${size}px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(kg.toFixed(places), 0, 0);
  ctx.restore();
}

/** The piece of land behind one page on a phone: quiet under the words, brighter in the open country round them. */
export function drawPhoneLand(land: Land, box: Box, view: Size): HTMLCanvasElement | null {
  const mx = GAP_X / 2;
  const my = GAP_Y / 2;
  const w = view.w + GAP_X;
  const h = view.h + GAP_Y;
  const made = sheet(w, h, Math.min(window.devicePixelRatio || 1, 2));
  if (!made) return null;
  const [canvas, ctx] = made;
  const cellSize = 7;
  const ground = groundOf(land, box.world);
  const grid = sample(Math.ceil(w / cellSize), Math.ceil(h / cellSize), (x, y) =>
    ground(box.x - mx + x * cellSize, box.y - my + y * cellSize),
  );
  const [quiet, quietHeavy, open, openHeavy]: [Lines, Lines, Lines, Lines] = [[], [], [], []];
  const marks: { kg: number; l: number[] }[] = [];
  for (let y = 0; y < grid.ny; y++) {
    for (let x = 0; x < grid.nx; x++) {
      const px = x * cellSize - mx;
      const py = y * cellSize - my;
      const inside = px > -cellSize && py > -cellSize && px < view.w && py < view.h;
      cell(grid, x, y, land.step, (n, ...at) => {
        const l = at.map((v) => v * cellSize);
        const heavy = n % HEAVY === 0;
        (inside ? (heavy ? quietHeavy : quiet) : heavy ? openHeavy : open).push(...l);
        const clear = px < -40 || px > view.w + 34 || py < -36 || py > view.h + 30;
        const week = LAND_WEEKS - ((box.y + py) / box.world.h) * LAND_WEEKS;
        if (heavy && clear && week >= land.firstWeek && !marks.some((m) => Math.hypot(m.l[0]! - l[0]!, m.l[1]! - l[1]!) < 260)) {
          marks.push({ kg: n * land.step, l });
        }
      });
    }
  }
  stroke(ctx, open, LOW, 1);
  stroke(ctx, openHeavy, HIGH, 1.2);
  stroke(ctx, quiet, FAINT, 1);
  stroke(ctx, quietHeavy, "#2b2b2b", 1.2);
  marks.forEach((m) => writeKilos(ctx, m.kg, m.l));
  canvas.style.position = "absolute";
  canvas.style.left = `${-mx}px`;
  canvas.style.top = `${-my}px`;
  return canvas;
}

/** A box to keep the land away from: left, top, right, bottom. */
export type Solid = readonly [number, number, number, number];
/** How far from the nearest word each brightness starts, in px. */
const TIERS = [12, 22, 36, 62] as const;
/** The colour of a fine, an ordinary and a heavy line in each of those bands; null is not drawn. */
const INK = [
  [null, null, null, FAINT, FAINT],
  [null, FAINT, FAINT, LOW, LOW],
  [null, FAINT, LOW, MID, MID],
] as const;

/** On a desktop the land fills only the ground with nothing on it, and dims as it nears a word. */
export function drawDeskLand(land: Land, box: Box, page: Size, solids: readonly Solid[]): HTMLCanvasElement | null {
  const { w, h } = page;
  const made = sheet(w, h, Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(1.6e7 / (w * h))));
  if (!made) return null;
  const [canvas, ctx] = made;
  const near = nearness(page, solids);
  const cellSize = 7;
  const ground = groundOf(land, box.world);
  const grid = sample(Math.ceil(w / cellSize), Math.ceil(h / cellSize), (x, y) => ground(box.x + x * cellSize, box.y + y * cellSize));
  const lines: Record<string, Lines> = { [FAINT]: [], [LOW]: [], [MID]: [] };
  for (let y = 0; y < grid.ny; y++) {
    for (let x = 0; x < grid.nx; x++) {
      const tier = near((x + 0.5) * cellSize, (y + 0.5) * cellSize);
      if (tier === 0) continue;
      cell(grid, x, y, land.step / 2, (n, ...at) => {
        const ink = INK[n % (HEAVY * 2) === 0 ? 2 : n % 2 === 0 ? 1 : 0][tier];
        if (ink) lines[ink]!.push(...at.map((v) => v * cellSize));
      });
    }
  }
  for (const ink of [FAINT, LOW, MID]) stroke(ctx, lines[ink]!, ink, 1);
  return canvas;
}

/** Which band each point falls in: 0 is against a word, 4 is open ground. */
function nearness({ w, h }: Size, solids: readonly Solid[]): (x: number, y: number) => 0 | 1 | 2 | 3 | 4 {
  const s = 10;
  const cols = Math.ceil(w / s) + 2;
  const rows = Math.ceil(h / s) + 2;
  const band = new Uint8Array(cols * rows).fill(4);
  const far = TIERS[3];
  for (const [l, t, r, b] of solids) {
    const x1 = Math.min(cols - 1, Math.ceil((r + far) / s));
    const y1 = Math.min(rows - 1, Math.ceil((b + far) / s));
    for (let y = Math.max(0, Math.floor((t - far) / s)); y <= y1; y++) {
      for (let x = Math.max(0, Math.floor((l - far) / s)); x <= x1; x++) {
        const d = Math.hypot(Math.max(l - x * s, 0, x * s - r), Math.max(t - y * s, 0, y * s - b));
        const found = TIERS.findIndex((edge) => d <= edge);
        const o = y * cols + x;
        if (found >= 0 && found < band[o]!) band[o] = found;
      }
    }
  }
  // A gap too small to be open ground gets no lines, so no crumbs are left between two words.
  const reach = 4;
  const wide = new Uint8Array(cols * rows);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (band[y * cols + x]! < 3) continue;
      for (let i = Math.max(0, x - reach); i <= Math.min(cols - 1, x + reach); i++) wide[y * cols + i] = 1;
    }
  }
  const out = band.slice();
  for (let x = 0; x < cols; x++) {
    for (let y = 0; y < rows; y++) {
      if (band[y * cols + x]! >= 3) continue;
      let open = false;
      for (let i = Math.max(0, y - reach); i <= Math.min(rows - 1, y + reach) && !open; i++) open = wide[i * cols + x] === 1;
      if (!open) out[y * cols + x] = 0;
    }
  }
  return (x, y) => out[Math.round(y / s) * cols + Math.round(x / s)]! as 0 | 1 | 2 | 3 | 4;
}

export interface NameLines {
  /** The picture's address, or null until `made` settles. */
  url: string | null;
  h: number;
  top: number;
  /** Held so the decoded picture stays in memory and a page's name never blinks in. */
  picture: HTMLImageElement;
  made: Promise<void>;
}

/**
 * A canvas as a picture with a short address: a data URL is the whole picture in text, and the browser re-reads it for
 * every letter that uses it. Asked for rather than waited for, since `toDataURL` holds everything up until the graphics
 * chip has handed the drawing back: 0.17 s for the first name on a slow phone.
 */
function pictureOf(canvas: HTMLCanvasElement, at: Pick<NameLines, "h" | "top">): NameLines {
  const lines: NameLines = { ...at, url: null, picture: new Image(), made: Promise.resolve() };
  lines.made = new Promise<Blob | null>((done) => canvas.toBlob(done)).then(async (blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    lines.picture.src = url;
    await lines.picture.decode().catch(() => undefined);
    lines.url = url;
  });
  return lines;
}

/** The lines a page's name is cut from: the same ground, surveyed many times closer. Null without a canvas. */
export function drawLetters(land: Land, name: Setting, at: { x: number; y: number }, world: Size): NameLines | null {
  const s = 3;
  const w = name.width + 8;
  const h = name.size * 0.84;
  const top = name.size * (RISE - 0.78);
  const made = sheet(w, h, Math.min(3, Math.max(2, window.devicePixelRatio || 1)));
  if (!made) return null;
  const [canvas, ctx] = made;
  const ground = groundOf(land, world);
  const ny = Math.ceil(h / s);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 1.5;
  name.xs.forEach((x0, i) => {
    const x1 = (name.xs[i + 1] ?? w) - 0.5;
    const nx = Math.ceil((x1 - x0) / s);
    const grid = sample(nx, ny, (x, y) => ground(at.x + x0 + x * s, at.y + top + y * s));
    // Each letter takes the spacing that suits its own slope, or a flat stretch would leave it blank.
    const slopes: number[] = [];
    for (let y = 0; y < ny; y++) {
      for (let x = 0; x < nx; x++) {
        const o = y * (nx + 1) + x;
        slopes.push(Math.hypot(grid.g[o + 1]! - grid.g[o]!, grid.g[o + nx + 1]! - grid.g[o]!) / s);
      }
    }
    slopes.sort((a, b) => a - b);
    const interval = Math.max(1e-5, slopes[Math.floor(slopes.length * 0.45)]! * 4.3);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, 0, x1 - x0, h);
    ctx.clip();
    ctx.beginPath();
    for (let y = 0; y < ny; y++) {
      for (let x = 0; x < nx; x++) {
        cell(grid, x, y, interval, (_n, a, b, c, d) => {
          ctx.moveTo(x0 + a * s, b * s);
          ctx.lineTo(x0 + c * s, d * s);
        });
      }
    }
    ctx.stroke();
    ctx.restore();
  });
  return pictureOf(canvas, { h, top });
}


/** The road between two neighbours on the trail: it leaves from the left of a name and crosses only open country. */
function road(ctx: CanvasRenderingContext2D, a: [number, number], b: [number, number]): void {
  const [from, to] = b[1] > a[1] ? [b, a] : [a, b];
  const same = from[1] === to[1];
  const y = from[1] - 66 - (same ? 0.3 : 0.5) * GAP_Y;
  const bend = 26;
  const way = Math.sign(to[0] - from[0]);
  ctx.moveTo(...from);
  if (way) {
    ctx.lineTo(from[0], y + bend);
    ctx.lineTo(from[0] + way * bend, y);
    ctx.lineTo(to[0] - way * bend, y);
    ctx.lineTo(to[0], y + (same ? bend : -bend));
  }
  ctx.lineTo(...to);
}

export interface WholeMapPlan {
  /** Where the country's corner falls on the canvas, and its scale. */
  x: number;
  y: number;
  s: number;
}

export function planWholeMap(world: Size, view: Size): WholeMapPlan {
  const s = Math.min((view.w - 44) / world.w, (view.h - 64) / world.h);
  return { x: (view.w - world.w * s) / 2 + 7, y: (view.h - world.h * s) / 2 + 8, s };
}

/** The whole country on one screen: heavy lines, the road through all seven pages, and a frame marked in weeks and weekdays. */
export function drawWholeMap(land: Land, boxes: readonly Box[], view: Size, plan: WholeMapPlan, mondays: (week: number) => string): HTMLCanvasElement | null {
  const made = sheet(view.w, view.h, Math.min(window.devicePixelRatio || 1, 2));
  if (!made) return null;
  const [canvas, ctx] = made;
  const { world } = boxes[0]!;
  const { x: ox, y: oy, s } = plan;
  const W = world.w * s;
  const H = world.h * s;
  const cellSize = 4;
  const ground = groundOf(land, world);
  const grid = sample(Math.ceil(W / cellSize), Math.ceil(H / cellSize), (x, y) => ground((x * cellSize) / s, (y * cellSize) / s));
  const thin: Lines = [];
  const heavy: Lines = [];
  const marks: { kg: number; l: number[] }[] = [];
  // A tablet's page is wide enough for its whole name, longer than a phone's.
  const names = boxes.map((b) => [b.x * s - 40, b.y * s - 10, b.x * s + Math.max(130, view.w * s), b.y * s + 120] as const);
  ctx.save();
  ctx.translate(ox, oy);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, H);
  ctx.clip();
  for (let y = 0; y < grid.ny; y++) {
    for (let x = 0; x < grid.nx; x++) {
      cell(grid, x, y, land.step, (n, ...at) => {
        const l = at.map((v) => v * cellSize);
        (n % HEAVY === 0 ? heavy : thin).push(...l);
        const [px, py] = l as [number, number];
        if (n % HEAVY || px < 30 || px > W - 30 || py < 30 || py > H - 30) return;
        if (LAND_WEEKS - (py / H) * LAND_WEEKS < land.firstWeek) return;
        if (names.some((b) => px > b[0] && px < b[2] && py > b[1] && py < b[3])) return;
        if (!marks.some((m) => Math.hypot(m.l[0]! - px, m.l[1]! - py) < 150)) marks.push({ kg: n * land.step, l });
      });
    }
  }
  stroke(ctx, thin, FAINT, 0.7);
  stroke(ctx, heavy, MID, 0.8);
  // The road, on a black bed so the lines stop short of it.
  const spots = boxes.map((b) => [b.x - 80, b.y + 66] as [number, number]);
  ctx.save();
  ctx.scale(s, s);
  ctx.beginPath();
  spots.slice(1).forEach((b, i) => road(ctx, spots[i]!, b));
  ctx.restore();
  ctx.lineCap = "butt";
  ctx.strokeStyle = "#000000";
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.setLineDash([5, 3]);
  ctx.strokeStyle = HIGH;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.setLineDash([]);
  marks.forEach((m) => writeKilos(ctx, m.kg, m.l, 11));
  spots.forEach(([x, y]) => {
    ctx.beginPath();
    ctx.arc(x * s, y * s, 4, 0, Math.PI * 2);
    ctx.fillStyle = "#000000";
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.5;
    ctx.fill();
    ctx.stroke();
  });
  ctx.restore();
  // The frame: a black and a grey length by turns, a week long at the sides and a day long at top and bottom.
  const e = 5;
  ctx.strokeStyle = HIGH;
  ctx.fillStyle = HIGH;
  ctx.lineWidth = 1;
  ctx.strokeRect(0, 0, W, H);
  ctx.strokeRect(-e, -e, W + 2 * e, H + 2 * e);
  const week = H / LAND_WEEKS;
  for (let i = 0; i < LAND_WEEKS; i += 2) {
    ctx.fillRect(-e, H - (i + 1) * week, e, week);
    ctx.fillRect(W, H - (i + 1) * week, e, week);
  }
  for (let d = 0; d < 7; d += 2) {
    ctx.fillRect((d * W) / 7, -e, W / 7, e);
    ctx.fillRect((d * W) / 7, H, W / 7, e);
  }
  ctx.font = `500 11px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  [..."MTWTFSS"].forEach((d, i) => ctx.fillText(d, ((i + 0.5) * W) / 7, -e * 1.7));
  ctx.textBaseline = "middle";
  // Every four weeks, or eight on a map so low that they would run into each other.
  for (let i = 1; i < LAND_WEEKS; i += 4 * week < 75 ? 8 : 4) {
    ctx.save();
    ctx.translate(-15, H - i * week);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(mondays(i), 0, 0);
    ctx.restore();
  }
  ctx.restore();
  return canvas;
}
