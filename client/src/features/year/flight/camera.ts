import { ACROSS, ALONG, clamp, groundAt, mix, weekOf, type Ground } from "./ground";

type Vec = readonly [x: number, y: number, z: number];
/** Four by four, a column at a time. */
type Matrix = readonly number[];

/** Where a flat map lies on the screen, in px. */
export interface Lie {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Its dots: how big, and how far under the middle of their row. */
  dot: readonly [radius: number, down: number];
}

/** Where the camera is. */
export interface Place {
  /** The week it is over. */
  week: number;
  /** How far it is turned aside, in radians. */
  turn: number;
  /** 0 is the flat map, 1 is in the air. */
  lift: number;
}

export interface View {
  matrix: Matrix;
  eye: Vec;
  /** Which way it looks across the land, and how much it takes in from top to bottom, both in radians. */
  heading: number;
  fov: number;
  /** 1 straight above, 0 flying. */
  above: number;
  /** How far up the hills are, 0 to 1. */
  tall: number;
  /** The dots of the flat map it rises from, while that is near. */
  dot: Lie["dot"];
}

const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const between = (a: Vec, b: Vec, t: number): Vec => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export const unit = (a: Vec): Vec => {
  const long = Math.hypot(...a) || 1;
  return [a[0] / long, a[1] / long, a[2] / long];
};

function lookAt(eye: Vec, to: Vec, up: Vec): Matrix {
  const z = unit([eye[0] - to[0], eye[1] - to[1], eye[2] - to[2]]);
  const x = unit(cross(up, z));
  const y = cross(z, x);
  return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1];
}
function lens(fov: number, aspect: number): Matrix {
  const [near, far] = [0.1, 120];
  const f = 1 / Math.tan(fov / 2);
  return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0];
}
const times = (a: Matrix, b: Matrix): Matrix =>
  Array.from({ length: 16 }, (_, i) => {
    const [c, r] = [i - (i % 4), i % 4];
    return a[r]! * b[c]! + a[r + 4]! * b[c + 1]! + a[r + 8]! * b[c + 2]! + a[r + 12]! * b[c + 3]!;
  });

/** Slow to start and to stop, from 0 at `from` to 1 at `to`. */
const eased = (t: number, from: number, to: number) => {
  const s = clamp((t - from) / (to - from), 0, 1);
  return s < 0.5 ? 4 * s ** 3 : 1 - (2 - 2 * s) ** 3 / 2;
};

export const xOf = (weekday: number) => (weekday - 3) * ACROSS;
export const zOf = (week: number) => -week * ALONG;
/** The height of the land at a point. */
export const landAt = (g: Ground, x: number, z: number) => groundAt(g.heights, x / ACROSS + 3, clamp(-z / ALONG, 0, g.weeks - 1));

/** The height the camera rides at, without the bumps. */
function calmAt({ calm, weeks }: Ground, week: number): number {
  const w = clamp(week, 0, weeks - 1);
  const i = Math.min(weeks - 2, Math.floor(w));
  const t = w - i;
  return mix(calm[i]!, calm[i + 1]!, t * t * (3 - 2 * t));
}

/** The larger of two, with no corner where one takes over from the other: the view would jerk there. */
const larger = (a: number, b: number) => (a + b + Math.hypot(a - b, 0.6)) / 2;

/** The way through: from side to side a little, as a valley goes, and out towards each record as it comes near. A phone sees so little from side to side that one set on a Monday would be gone in half a second. */
function winding({ peaks }: Ground, week: number): number {
  let by = 0.15;
  let aside = by * (1.5 * Math.sin(week * 0.33) + 0.7 * Math.sin(week * 0.71 + 1));
  for (const day of peaks) {
    const near = Math.exp(-(((week - Math.floor(day / 7)) / 3) ** 2));
    aside += near * 0.6 * xOf(day % 7);
    by += near;
  }
  return aside / by;
}

/** What the camera sees on a screen of `w` by `h`. At lift 0 the land lies exactly in `lie()`, where the flat drawing of it is. */
export function viewFrom(g: Ground, { week, turn, lift }: Place, w: number, h: number, lie: () => Lie, sway: boolean): View {
  const upright = h > w;
  const above = 1 - eased(lift, 0.16, 1);
  const [s, c] = [Math.sin(turn), Math.cos(turn)];
  const [from, last] = [weekOf(g.first), weekOf(g.last)];
  // Up to two weeks ahead of the day it tells of to begin with, or it would look down over the edge of the land. That day catches up with it.
  const long = Math.min(8, last - from);
  const at = week + (long / 4) * clamp(1 - (week - from) / long, 0, 1) ** 2;

  // The day it is over lies ahead, low on the screen. At the end it draws back and up, or there would be nothing left to see.
  const end = eased(week, last - 6, last + 1);
  // A phone sees less from side to side, so it goes further back, and straight, for the whole of the last week.
  const way = (over: number) => (sway ? winding(g, over) * (upright ? 1 - end : 1) : 0);
  const back = upright ? 6 + 8 * end : 5.6 + 5 * end;
  const up = upright ? 4.7 + 2.8 * end : 3.7 + 1.6 * end;
  const ahead = (upright ? 6.5 : 8) - 7.5 * end;
  const [x0, z0] = [way(at) + s * back, zOf(at) + c * back];
  // Never lower than a little over the hills under it and just before it.
  const floor = [0, 1.6, 3.2].map((d) => landAt(g, x0 - s * d, z0 - c * d)).reduce(larger) + 1.6;
  const flyEye: Vec = [x0, larger(calmAt(g, at) + up, floor), z0];
  const next = at + ahead / ALONG;
  const flyFov = upright ? 1.06 : 0.82;
  // Looks up where the year climbs ahead, as far as today, or the hills would leave the figure no sky.
  const most = c > 0 ? ((g.last / 7) * ALONG + z0) / c : 48;
  let climb = -9;
  for (let i = 4; i <= 24; i++) {
    const far = Math.min(i * 2, most);
    climb = Math.max(climb, (calmAt(g, (c * far - z0) / ALONG) + 2.6 - flyEye[1]) / far);
  }
  const sky = flyEye[1] + (climb - 0.42 * Math.tan(flyFov / 2)) * (back + ahead);
  const flyTo: Vec = [way(next) - s * ahead, larger(calmAt(g, next) + 0.9, sky), zOf(at) - c * ahead];

  // From above, the land fills the screen at both ends of the year.
  const high = upright ? 25 : 17;
  const half = high * Math.tan(0.41);
  const z = zOf(week);
  const mid = clamp(z - 4.6 * ALONG, zOf(g.last / 7) + half * 0.8, -half * 0.98);
  const eye = between(flyEye, [0, high, mid], above);
  const to = between(flyTo, [0, 0, mid], above);
  const fov = mix(flyFov, 0.82, above);
  const tilt = (way(at + 0.6) - way(at - 0.6)) * 0.035 * (1 - above);
  const matrix = [...times(lens(fov, w / h), lookAt(eye, to, unit([tilt * c, mix(1, 0.02, above), tilt * s - above])))];

  // Squeezed into the flat map to begin with, and let out about the week it is over.
  const squeeze = 1 - eased(lift, 0, 0.55);
  let spot: Lie["dot"] = [2, 0];
  if (squeeze > 0) {
    const map = lie();
    spot = [mix(2, map.dot[0], squeeze), map.dot[1] * squeeze];
    const px = h / 2 / half;
    const [wide, long] = [(map.w / 7 / (px * ACROSS)) ** squeeze, (map.h / g.weeks / (px * ALONG)) ** squeeze];
    const [cx, cy] = [w / 2, h / 2 + px * (z - mid)];
    const [mx, my] = [map.x + map.w / 2, map.y + ((g.weeks - 0.5 - week) / g.weeks) * map.h];
    const shiftX = (2 * (mix(cx, mx, squeeze) - wide * cx)) / w + wide - 1;
    const shiftY = 1 - long - (2 * (mix(cy, my, squeeze) - long * cy)) / h;
    for (let i = 0; i < 16; i += 4) {
      matrix[i] = wide * matrix[i]! + shiftX * matrix[i + 3]!;
      matrix[i + 1] = long * matrix[i + 1]! + shiftY * matrix[i + 3]!;
    }
  }
  return { matrix, eye, heading: Math.atan2(eye[0] - to[0], eye[2] - to[2]), fov, above, tall: eased(lift, 0.28, 0.94), dot: spot };
}

/** The way to look for what is this many px right of the middle. */
export const towards = ({ heading, fov }: View, px: number, h: number) => heading - Math.atan(((2 * px) / h) * Math.tan(fov / 2));

/** Where a point is on the screen, in px, and how far in front of the camera. */
export function project({ matrix: m }: View, [x, y, z]: Vec, w: number, h: number): [x: number, y: number, depth: number] {
  const depth = m[3]! * x + m[7]! * y + m[11]! * z + m[15]!;
  return [
    ((m[0]! * x + m[4]! * y + m[8]! * z + m[12]!) / depth + 1) * (w / 2),
    (1 - (m[1]! * x + m[5]! * y + m[9]! * z + m[13]!) / depth) * (h / 2),
    depth,
  ];
}

/** How far down the screen the land meets the sky, looking that way, in steps no longer than `step`: a far hilltop is narrow, and a near one is large. */
export function skyline(g: Ground, view: View, way: number, h: number, step: number): number {
  // No further than where the land ends, today, and up to its very edge.
  const end = (view.eye[2] - zOf(g.last / 7 - 0.5)) / Math.cos(way);
  const most = end > 0 ? Math.min(60, end) : 60;
  let top = h;
  for (let far = 3; ; far = Math.min(most, far + clamp(far * 0.06, 0.02, step))) {
    const [x, z] = [view.eye[0] - Math.sin(way) * far, view.eye[2] - Math.cos(way) * far];
    // A lip can stand half a sheet higher than the smooth land.
    top = Math.min(top, project(view, [x, (landAt(g, x, z) + g.thick / 2) * view.tall, z], 1, h)[1]);
    if (far >= most) return top;
  }
}
