/**
 * The logo, drawn on a 1024 square: a huge world breaking into pieces that fly up to a ringed one. Everything is made
 * of one mark, a chisel cut that gets chunkier towards the light at the top right. generate-icons.mjs turns it into the
 * app's icons, and og-image.mts into the picture a link shows.
 */

const { PI, sin, cos, hypot, max, min, sqrt } = Math;
const SIZE = 1024;
const WHITE = "#fff";
const BLACK = "#000";

const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => {
  const t = max(0, min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const draw = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join("");
const shape = (points) => `M${points.map((p) => p.map((v) => v.toFixed(1)).join(" ")).join("L")}Z`;
const dot = (x, y, r, fill) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;

/** One chisel cut along at(t), from t0 to t1: sharp at the start, widest early, blunt at the end. */
function cut(at, t0, t1, width) {
  if (width < 1.5) return "";
  const N = 16;
  const line = Array.from({ length: N + 1 }, (_, i) => at(mix(t0, t1, i / N)));
  const left = [];
  const right = [];
  line.forEach(([x, y], i) => {
    const [a, b] = [line[max(0, i - 1)], line[min(N, i + 1)]];
    const d = hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const half = (width * smooth(-0.02, 0.24, i / N) * (1 - (0.5 * i) / N)) / 2;
    const [nx, ny] = [(-(b[1] - a[1]) / d) * half, ((b[0] - a[0]) / d) * half];
    left.push([x + nx, y + ny]);
    right.unshift([x - nx, y - ny]);
  });
  return `<path d="${shape([...left, ...right])}" fill="${WHITE}"/>`;
}

/** A place on a ball: y runs down its axis from -1 to 1, a goes round it. */
const onBall = (y, a) => {
  const r = sqrt(max(0, 1 - y * y));
  return [r * cos(a), y, r * sin(a)];
};
/** Tips the ball: ax towards us or away, az sideways. */
const tip = ([x, y, z], ax, az) => {
  const down = y * cos(ax) + z * sin(ax);
  return [x * cos(az) - down * sin(az), x * sin(az) + down * cos(az), -y * sin(ax) + z * cos(ax)];
};
const place = (p, r, cx, cy) => [cx + r * p[0], cy + r * p[1]];

/** A ball's marks, in staggered rows; f draws one, given its path and its row. */
const rowsOf = (rows, around, f) =>
  draw(rows, (j) => {
    const y = -1 + (2 * (j + 0.5)) / rows;
    const n = max(5, Math.round(around * sqrt(1 - y * y)));
    return draw(n, (i) => f((q) => onBall(y, (2 * PI * (i + 0.5 * (j % 2) + q)) / n), y));
  });

/** The huge world, mostly off a picture this wide and high, its rows running with the edge that shows. */
function bigWorld({ r, cx, cy, rows, around, width }, wide = SIZE, high = SIZE) {
  const [ax, az] = [-0.2, 0.56];
  return rowsOf(rows, around, (at, y) => {
    const p = tip(at(0.45), ax, az);
    const [x, top] = place(p, r, cx, cy);
    if (p[2] < 0.02 || min(x, top) < -90 || x > wide + 86 || top > high + 86) return "";
    const light = 0.2 + 0.85 * smooth(0.25, -0.98, y);
    const edge = 0.4 + 0.6 * smooth(0, 0.45, p[2]);
    const side = mix(0.35, 1.08, smooth(cx - r * 0.45, cx + r * 0.66, x));
    const w = width * light * edge * side;
    return w < 2.4 ? "" : cut((t) => place(tip(at(t), ax, az), r, cx, cy), 0.93, 0.03, w);
  });
}

/** The ringed world: the ring's far half, the ball in front of it, then the near half across the ball. */
function ringedWorld(cx, cy, r) {
  const [ax, az, rho, gap] = [0.36, -0.5, 1.5, 0.2];
  const z = r / 172;
  const onRing = (a, d) => place(tip(onBall(0, a).map((v) => v * d), ax, az), r, cx, cy);
  const half = (near) =>
    draw(2, (j) =>
      draw(46, (i) => {
        const a = (q) => (2 * PI * (i + 0.5 * j + q)) / 46;
        if (tip(onBall(0, a(0.4)), ax, az)[2] > 0 !== near) return "";
        return cut((t) => onRing(a(t), rho + gap * j), 0.86, 0.04, 22 * z);
      }),
    );
  const ball = rowsOf(12, 29, (at) => {
    const p = tip(at(0.4), 0.42, az);
    if (p[2] < 0.1) return "";
    const light = max(0, 0.5 * p[0] - 0.5 * p[1] + 0.707 * p[2]);
    const w = 36 * z * (0.12 + 1.05 * light ** 1.5) * (0.35 + 0.65 * p[2]);
    return cut((t) => place(tip(at(t), 0.42, az), r, cx, cy), 0.9, 0.04, w);
  });
  const arc = (d) => Array.from({ length: 51 }, (_, i) => onRing((PI * i) / 50, d));
  const lane = shape([...arc(rho - 0.24), ...arc(rho + gap + 0.28).reverse()]);
  return `${half(false)}${dot(cx, cy, r + 6 * z, BLACK)}${ball}<path d="${lane}" fill="${BLACK}"/>${half(true)}`;
}

/** Loose pieces flying from one place to another, closing in and shrinking. The seed keeps them where they are. */
function pieces([x0, y0], [x1, y1], { count, spread, width, seed, clear }) {
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const d = hypot(x1 - x0, y1 - y0);
  const [ux, uy] = [(x1 - x0) / d, (y1 - y0) / d];
  const put = [];
  let out = "";
  for (let i = 0; i < count * 12 && put.length < count; i++) {
    const t = rnd();
    const v = (rnd() + rnd() - 1) * spread * (1 - 0.72 * t);
    const [x, y] = [x0 + ux * d * t - uy * v, y0 + uy * d * t + ux * v];
    const w = width * (1 - 0.6 * t) * (0.6 + 0.5 * rnd());
    const turn = (rnd() - 0.5) * 0.7;
    if (!clear(x, y) || put.some((p) => hypot(p[0] - x, p[1] - y) < width * 1.25)) continue;
    put.push([x, y]);
    const [dx, dy] = [ux * cos(turn) - uy * sin(turn), uy * cos(turn) + ux * sin(turn)];
    out += cut((e) => [x + dx * w * 1.45 * (e - 0.5), y + dy * w * 1.45 * (e - 0.5)], 1, 0, w);
  }
  return out;
}

const tile = `<rect width="${SIZE}" height="${SIZE}" fill="${BLACK}"/>`;
const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}">${body}</svg>\n`;

/** The whole scene; the ringed world and the big one can move, and the pieces stay between them. */
function scene([rx, ry, rr], [bx, by]) {
  const big = { r: 620, cx: bx, cy: by, rows: 22, around: 70, width: 46 };
  const clear = (x, y) => hypot(x - rx, y - ry) > rr * 1.19 && hypot(x - bx, y - by) > big.r + 24;
  const flying = pieces([bx + 280, by - 500], [bx + 410, by - 690], { count: 16, spread: 260, width: 30, seed: 12, clear });
  return svg(tile + bigWorld(big) + flying + ringedWorld(rx, ry, rr));
}

/** Home screens. The system rounds the corners. */
export const icon = () => scene([648, 330, 172], [150, 1190]);

/** Android may crop to a circle 40% of the width in radius, so the ringed world comes in; the big one still bleeds off. */
export const maskableIcon = () => scene([590, 398, 150], [150, 1222]);

/** Browser tabs: the same scene at 16 pixels, so a solid ball, a plain ring, fewer marks and a tile of its own. */
export function tabIcon() {
  const [x, y, r] = [640, 340, 150];
  const z = r / 92;
  const ring = `<ellipse cx="${x}" cy="${y}" rx="${(196 * z).toFixed(1)}" ry="${(58 * z).toFixed(1)}" fill="none" stroke="${WHITE}" stroke-width="${(34 * z).toFixed(1)}"/>`;
  const ringed = `<g transform="rotate(-27 ${x} ${y})">${ring}${dot(x, y, (112 * z).toFixed(1), BLACK)}${dot(x, y, r, WHITE)}</g>`;
  const big = bigWorld({ r: 620, cx: 150, cy: 1190, rows: 11, around: 34, width: 96 });
  const corner = `<clipPath id="tile"><rect width="${SIZE}" height="${SIZE}" rx="232"/></clipPath>`;
  const edge = `<rect x="16" y="16" width="992" height="992" rx="216" fill="none" stroke="#333" stroke-width="32"/>`;
  return svg(`${corner}<g clip-path="url(#tile)">${tile}${big}${ringed}</g>${edge}`);
}

/** The scene on a wide picture, with the top left corner left clear for the name. */
export function wideScene(wide, high) {
  const [rx, ry, rr] = [922, 214, 148];
  const big = { r: 1000, cx: 210, cy: 1400, rows: 34, around: 110, width: 48 };
  // Loose pieces keep off the big world, and off an oval round the ringed one that leans as its ring does.
  const clear = (x, y) => {
    const [dx, dy] = [x - rx, y - ry];
    const [along, across] = [dx * cos(0.5) - dy * sin(0.5), dx * sin(0.5) + dy * cos(0.5)];
    return hypot(along / 1.95, across / 1.25) > rr && hypot(x - big.cx, y - big.cy) > big.r + 26;
  };
  const flying = pieces([560, 470], [790, 320], { count: 24, spread: 300, width: 32, seed: 12, clear });
  return bigWorld(big, wide, high) + flying + ringedWorld(rx, ry, rr);
}
