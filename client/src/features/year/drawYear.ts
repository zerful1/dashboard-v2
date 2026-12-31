import { shiftISO } from "@dashboard/shared";
import { heightAt } from "@/land/field";
import { cell, sample } from "@/land/contour";
import { FONT, HIGH, LOW, MID, sheet, stroke, turnOf, writeKilos, type Lines } from "@/land/draw";
import { monthStarts, type YearMap } from "./yearMap";

/** Left, top, right, bottom. */
type Area = [number, number, number, number];
interface Word {
  text: string;
  x: number;
  y: number;
  size: number;
  weight: number;
}

/** A day trained: how big its dot is, and how far under the middle of its row. Bigger where a short history leaves the rows tall. */
export const dotOf = (near: boolean, rowH: number): [radius: number, down: number] => (near ? [4.5, 5] : [Math.min(2.6, 1.3 + rowH * 0.04), 0]);

/** A height written at (x, y), turned by `turn`, touches the date in a day's corner. Judged by its middle alone, 83.5 stood
 *  over the end of a 14. */
export function overDate(x: number, y: number, turn: number, colW: number, rowH: number): boolean {
  const [cos, sin] = [Math.abs(Math.cos(turn)), Math.abs(Math.sin(turn))];
  const [halfW, halfH] = [15 * cos + 7 * sin, 15 * sin + 7 * cos];
  return [0, 1].some((col) =>
    [0, 1].some((row) => {
      const [left, top] = [(Math.floor(x / colW) + col) * colW + 6, (Math.floor(y / rowH) + row) * rowH + 4];
      return x + halfW > left - 2 && x - halfW < left + 17 && y + halfH > top && y - halfH < top + 14;
    }),
  );
}

/** The year on one canvas. `near` is the closer survey: twice the lines, day numbers and the borders between months. */
export function drawYear(map: YearMap, w: number, h: number, near: boolean): HTMLCanvasElement | null {
  const made = sheet(w, h, Math.min(window.devicePixelRatio || 1, 2));
  if (!made) return null;
  const [canvas, ctx] = made;
  const { weeks } = map;
  const colW = w / 7;
  const rowH = h / weeks;
  const s = near ? 6 : 3;
  const step = near ? map.step : map.step * 2;
  const index = (date: string) => Math.round((Date.parse(date) - Date.parse(map.start)) / 864e5);
  const first = index(map.first);
  const last = index(map.today);
  const X = (i: number) => ((i % 7) + 0.5) * colW;
  const Y = (i: number) => (weeks - 1 - Math.floor(i / 7) + 0.5) * rowH;
  const offOn = (i: number) => map.off.some((o) => i >= o.from && i <= o.to);

  // The lines. Days off are broken ones, and days not lived yet have none.
  const grid = sample(Math.ceil(w / s), Math.ceil(h / s), (x, y) =>
    heightAt(map, ((x * s) / w) * 7 - 0.5, weeks - 0.5 - ((y * s) / h) * weeks),
  );
  const [thin, heavy, thinOff, heavyOff]: [Lines, Lines, Lines, Lines] = [[], [], [], []];
  const kilos: { kg: number; l: number[] }[] = [];
  const kinds = Array.from({ length: weeks * 7 }, (_, i) => (i < first || i > last ? 0 : offOn(i) ? 2 : 1));
  for (let y = 0; y < grid.ny; y++) {
    for (let x = 0; x < grid.nx; x++) {
      const row = weeks - 1 - Math.min(weeks - 1, Math.floor(((y + 0.5) * s) / rowH));
      const kind = kinds[row * 7 + Math.min(6, Math.floor(((x + 0.5) * s) / colW))];
      if (!kind || (kind === 2 && (x * 2 + y * 3) % (near ? 5 : 4))) continue;
      cell(grid, x, y, step, (n, ...at) => {
        const l = at.map((v) => v * s);
        const big = n % 10 === 0;
        (kind === 2 ? (big ? heavyOff : thinOff) : big ? heavy : thin).push(...l);
        if (big && kind === 1) kilos.push({ kg: n * step, l });
      });
    }
  }
  stroke(ctx, thin, "#2f2f2f", 1);
  stroke(ctx, heavy, near ? "#6e6e6e" : HIGH, 1.2);
  stroke(ctx, thinOff, LOW, 1);
  stroke(ctx, heavyOff, MID, 1);

  const say = (t: Word, colour: string) => {
    ctx.font = `${t.weight} ${t.size}px ${FONT}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#000000";
    ctx.lineWidth = 5;
    ctx.strokeText(t.text, t.x, t.y);
    ctx.fillStyle = colour;
    ctx.fillText(t.text, t.x, t.y);
  };

  if (near) {
    // Month borders, stepped the way a calendar's are, then the day numbers.
    ctx.setLineDash([9, 4, 2, 4]);
    ctx.strokeStyle = MID;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (const { col, row } of monthStarts(map)) {
      const foot = (row + 1) * rowH;
      if (col) {
        ctx.moveTo(0, row * rowH);
        ctx.lineTo(col * colW, row * rowH);
        ctx.lineTo(col * colW, foot);
        ctx.lineTo(w, foot);
      } else {
        ctx.moveTo(0, foot);
        ctx.lineTo(w, foot);
      }
    }
    ctx.stroke();
    ctx.setLineDash([]);
    for (let i = first; i <= last; i++) {
      say({ text: String(Number(shiftISO(map.start, i).slice(8))), x: X(i) - colW / 2 + 6, y: Y(i) - rowH / 2 + 11, size: 12, weight: 500 }, HIGH);
    }
  }

  // The words: records newest first, then what the days off were for. One with no room for all of it is left out; its peak stays.
  const words: Word[] = [];
  const taken: Area[] = [];
  const tips = map.peaks.map((p): Area => [X(p.i) - 5, Y(p.i) - 6, X(p.i) + 5, Y(p.i) + 6]);
  // Clear of the corners round the day it opens on, too.
  if (!near) {
    const [x, y] = [X(last - 1), Math.min(h - 13, Math.max(13, Y(last - 1)))];
    tips.push([x - 13, y - 13, x + 13, y + 13]);
  }
  const write = (apart: number) => {
    words.length = taken.length = 0;
    const place = (text: string, size: number, weight: number, tries: ((width: number) => [x: number, y: number])[]) => {
      ctx.font = `${weight} ${size}px ${FONT}`;
      const width = ctx.measureText(text).width;
      const half = size * 0.62;
      for (const [x, at] of tries.map((t) => t(width))) {
        // Whole at the edges too: a year on a phone has rows 6 px high, and the newest week's names were cut in two.
        const y = Math.min(h - half, Math.max(half, at));
        const b: Area = [x - 5, y - half, x + width + 5, y + half];
        const hits = (all: Area[], by: number) => all.some((c) => b[0] < c[2] && b[2] > c[0] && b[1] - by < c[3] && b[3] + by > c[1]);
        if (x < 0 || x + width > w || hits(taken, apart) || hits(tips, 0)) continue;
        taken.push(b);
        words.push({ text, x, y, size, weight });
        return;
      }
    };
    if (near || w > 215) {
      for (const p of [...map.peaks].reverse()) {
        const x = X(p.i);
        const y = Y(p.i);
        const right = (): [number, number] => [x + 10, y];
        const left = (width: number): [number, number] => [x - 10 - width, y];
        const off = (by: number) => (width: number): [number, number] => [Math.max(4, Math.min(w - width - 4, x - width / 2)), y + by];
        if (near) place(`${p.exercise_name} ${p.weightKg} × ${p.reps}`, 13, 700, [off(20)]);
        else place(`${p.exercise_name} ${p.weightKg}`, 12, 700, [...(p.i % 7 < 4 ? [right, left] : [left, right]), off(15), off(-15)]);
      }
    }
    for (const o of map.off) {
      if (!o.reason) continue;
      const mid = Math.floor((o.from + o.to) / 2);
      const y = Y(mid) + (near ? 5 : 0);
      const centres = near ? [X(mid)] : [w / 2, w * 0.84, w * 0.16];
      place(o.reason, near ? 13 : 12, 500, centres.map((c) => (width) => [Math.max(2, Math.min(w - width - 2, c - width / 2)), y]));
    }
  };
  // Never over more than a quarter of the year: on a short window fourteen names hid the land they stand on. They thin out evenly.
  const covered = () => taken.reduce((sum, [l, t, r, b]) => sum + (r - l) * (b - t), 0) / (w * h);
  let apart = 0;
  do write(apart); while (!near && covered() > 0.27 && (apart += 4) < 60);

  // The kilos, on their own lines and clear of everything else.
  const busy = (x: number, y: number, turn: number) => {
    if (taken.some((b) => x > b[0] - 16 && x < b[2] + 16 && y > b[1] - 8 && y < b[3] + 8)) return true;
    const dx = x - (Math.floor(x / colW) + 0.5) * colW;
    if (!near) return Math.abs(dx) < 14;
    // The corners round the day it opens on (Maps.tsx).
    const [cx, cy] = [Math.abs(x - X(last - 1)) - colW / 2, y - Y(last - 1)];
    if (Math.abs(cx) < 28 && (Math.abs(cy + rowH / 2) < 18 || Math.abs(cy - rowH / 2 + 18) < 18)) return true;
    const dy = y - (Math.floor(y / rowH) + 0.5) * rowH;
    return Math.hypot(dx, dy - 5) < 24 || overDate(x, y, turn, colW, rowH);
  };
  const written: number[][] = [];
  const places = Number.isInteger(Math.round(step * 1000) / 100) ? 0 : 1;
  for (const { kg, l } of kilos) {
    const [x, y] = l as [number, number];
    if (x < 24 || x > w - 24 || y < 14 || y > h - 14 || busy(x, y, turnOf(l))) continue;
    if (written.some((p) => Math.hypot(p[0]! - x, p[1]! - y) < (near ? 230 : 96))) continue;
    written.push(l);
    writeKilos(ctx, kg, l, 11, places);
  }

  // A dot for a day trained, and a peak for the month's record.
  const peaks = new Set(map.peaks.map((p) => p.i));
  const dots = new Set([...map.trained, ...peaks]);
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#000000";
  const [radius, down] = dotOf(near, rowH);
  for (const i of dots) {
    const x = X(i);
    let y = Y(i) + down;
    ctx.beginPath();
    if (peaks.has(i)) {
      const r = near ? 9 : 5.5;
      y = Math.min(h - r, Math.max(r, y));
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r, y + r * 0.72);
      ctx.lineTo(x - r, y + r * 0.72);
      ctx.closePath();
      ctx.lineWidth = 4;
    } else {
      if (!near && taken.some((b) => x > b[0] - 3 && x < b[2] + 3 && y > b[1] && y < b[3])) continue;
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.lineWidth = near ? 5 : 2.4;
    }
    ctx.stroke();
    ctx.fill();
  }
  words.forEach((t) => say(t, "#ffffff"));
  return canvas;
}
