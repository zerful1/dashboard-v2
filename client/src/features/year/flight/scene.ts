import { landAt, project, skyline, towards, unit, viewFrom, xOf, zOf, type Lie, type Place, type View } from "./camera";
import { ACROSS, ALONG, clamp, groundAt, mix, weekOf, type Ground } from "./ground";
import { shaders } from "./shaders";

/** Weeks a second, flying by itself: a year in under a minute. */
const PACE = 1.05;
/** How long the dive takes, and the way back up, in seconds. */
const DIVE = 2.7;
const CLIMB = 1.5;
/** No sharper than this, in pixels: a 4K screen would draw nine times a phone's. */
const MOST_PIXELS = 4.5e6;

/** Something standing on the land: a point that is moved over it, with a name above and perhaps a pole below. */
export interface Mark {
  weekday: number;
  week: number;
  /** How far over the ground the point is. */
  tall: number;
  el: HTMLElement;
  name: HTMLElement;
  pole: HTMLElement | null;
}

export interface Frame {
  week: number;
  /** The day under the middle of the view. */
  day: number;
  /** It is flying by itself, so whatever else says where it is has to follow. */
  gliding: boolean;
  /** It isn't on its way anywhere. */
  still: boolean;
  above: number;
  /** How far down the screen the land meets the sky, in the middle and where the figure's decimal point stands. */
  sky: number;
  point: number;
  w: number;
  h: number;
}

/** What is written over the land and behind it, in px. */
export interface Words {
  /** How far down the figure reaches: names stand under it. */
  foot: number;
  /** How far right of the middle its decimal point is. */
  point: number;
  /** Where the date and the buttons begin: names stop short of them. */
  floor: number;
}

/** How sharp to draw so that a slow phone keeps up: give it each frame's time in ms. */
export function sharpness(): (ms: number) => number {
  let [scale, sum, frames, before] = [1, 0, 0, 0];
  let settled = false;
  return (ms) => {
    // Over a second is a tab that was hidden, not a slow frame.
    if (settled || ms > 1000) return scale;
    sum += ms;
    if (++frames < 24) return scale;
    const mean = sum / frames;
    sum = frames = 0;
    if (before && mean > before * 0.85) {
      // It was no help: a phone that is saving its battery is slow at any size.
      scale /= 0.75;
      settled = true;
    } else if (mean > 22 && scale > 0.45) {
      scale *= 0.75;
      before = mean;
    } else before = 0;
    return scale;
  };
}

/** The hills as a grid of points: weekday, week, and how much of a low sun falls there past the hills before it. */
export function mesh(g: Ground, fine: number): { points: Float32Array; corners: Uint32Array } {
  // The week before and the week after stand on either side.
  const [nx, ny, row] = [21 * fine, g.weeks * fine, 21 * fine + 1];
  const y = new Float32Array(row * (ny + 1));
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) y[j * row + i] = groundAt(g.heights, i / fine - 7.5, j / fine - 0.5);
  const highest = y.reduce((a, b) => Math.max(a, b));
  const [dx, dz] = [ACROSS / fine, ALONG / fine];
  const sun = unit([-0.8, 0.4, 0.2]);
  const flat = Math.hypot(sun[0], sun[2]);
  const [di, dj, rise] = [sun[0] / flat / dx, -sun[2] / flat / dz, sun[1] / flat];
  const points = new Float32Array(row * (ny + 1) * 3);
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++) {
      const o = j * row + i;
      const here = y[o]!;
      const across = (y[j * row + Math.min(nx, i + 1)]! - y[j * row + Math.max(0, i - 1)]!) / (2 * dx);
      const along = (y[Math.min(ny, j + 1) * row + i]! - y[Math.max(0, j - 1) * row + i]!) / (2 * dz);
      // Nothing made in here but numbers: it runs over a million times before the first picture.
      let shade = 0;
      for (let k = 1; k <= 26 && shade < 1; k++) {
        const far = k * 0.24;
        const a = i + di * far;
        const b = j + dj * far;
        if (a < 0 || b < 0 || a >= nx || b >= ny || here + far * rise > highest) break;
        const p = Math.floor(a);
        const q = Math.floor(b);
        const c = q * row + p;
        const top = mix(mix(y[c]!, y[c + 1]!, a - p), mix(y[c + row]!, y[c + row + 1]!, a - p), b - q);
        shade = Math.max(shade, (top - here - far * rise) / (0.12 + far * 0.09));
      }
      const lit = Math.max(0, sun[1] - across * sun[0] + along * sun[2]) / Math.hypot(across, 1, along);
      points[o * 3] = i / fine - 7.5;
      points[o * 3 + 1] = j / fine - 0.5;
      points[o * 3 + 2] = lit ** 1.25 * (1 - Math.min(1, shade));
    }
  }
  const corners = new Uint32Array(nx * ny * 6);
  let k = 0;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * row + i;
      for (const corner of [a, a + 1, a + row, a + row, a + 1, a + row + 1]) corners[k++] = corner;
    }
  }
  return { points, corners };
}

/** Hands the land to the graphics chip. Gives back what draws one view of it; throws where the chip can't. */
function painter(gl: WebGL2RenderingContext, g: Ground, { points, corners }: ReturnType<typeof mesh>) {
  const program = gl.createProgram();
  shaders(g).forEach((source, i) => {
    const shader = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? "No shader");
  });
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "No program");
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, corners, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 12, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 12, 8);
  // Counted from a heavy line near them: the chip's numbers are too coarse for a tenth of 85 kilos.
  const base = Math.round(g.kilos[0]! / (g.step * 20)) * g.step * 20;
  const days = new Float32Array(g.heights.flatMap((y, i) => [y, g.kilos[i]! - base, Number(g.off[i]), Number(g.trained[i])]));
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, g.heights.length, 1, 0, gl.RGBA, gl.FLOAT, days);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.enable(gl.DEPTH_TEST);
  // Nothing is drawn where there is sky, so the figure behind the canvas shows there and the hills stand in front of it.
  gl.clearColor(0, 0, 0, 0);
  const [uView, uEye, uDot, uDpr, uFar, uTall] = ["uView", "uEye", "uDot", "uDpr", "uFar", "uTall"].map((name) => gl.getUniformLocation(program, name));
  return (view: View, w: number, h: number, dpr: number) => {
    gl.viewport(0, 0, w, h);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(uView!, false, view.matrix);
    gl.uniform3fv(uEye!, view.eye);
    gl.uniform2fv(uDot!, view.dot);
    gl.uniform1f(uDpr!, dpr);
    gl.uniform1f(uFar!, mix(38, 90, view.above));
    gl.uniform1f(uTall!, view.tall);
    gl.drawElements(gl.TRIANGLES, corners.length, gl.UNSIGNED_INT, 0);
  };
}

export interface Scene {
  /** Flies to a week by hand, or is there at once. */
  go: (week: number, atOnce?: boolean) => void;
  /** Flies on by itself, or comes to a stop. */
  cruise: (on: boolean) => void;
  turn: (by: number) => void;
  level: () => void;
  /** Down from the flat map into the hills, or back up to it; `then` is called there. */
  dive: (down: boolean, then?: () => void) => void;
  stop: () => void;
}

/** Draws the hills on a canvas, only while something moves. Null where the device can't. */
export function startScene({ canvas, ground: g, marks, lie, sway, start, onFrame, onArrive }: {
  canvas: HTMLCanvasElement;
  ground: Ground;
  marks: readonly Mark[];
  /** Where the flat map lies over the canvas now, for the land to rise from and settle on. */
  lie: () => Lie;
  /** Swings along the way, and takes time over the dive. Off for someone who asked for less motion. */
  sway: boolean;
  /** The week to begin over. */
  start: number;
  /** Called with each frame, to put the figure in its sky. */
  onFrame: (frame: Frame) => Words;
  /** It has flown to today by itself. */
  onArrive: () => void;
}): Scene | null {
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: true, premultipliedAlpha: true });
  if (!gl) return null;
  const land = mesh(g, canvas.clientWidth > 900 ? 12 : 7);
  let paint: ReturnType<typeof painter>;
  try {
    paint = painter(gl, g, land);
  } catch {
    return null;
  }

  const [from, end] = [weekOf(g.first), weekOf(g.last)];
  const now: Place = { week: start, turn: 0, lift: sway ? 0 : 1 };
  const want: Place = { ...now };
  const sharp = sharpness();
  let [w, h, dpr, scale] = [0, 0, 1, 1];
  let [frame, last, pace] = [0, 0, 0];
  let words: Words = { foot: 0, point: 0, floor: 0 };
  /** The figure's foot, followed without a jump when it comes and goes. */
  let foot = 0;
  let cruising = false;
  let landed: (() => void) | undefined;
  let sky: { line: number; point: number } | null = null;
  const stands = marks.map((m) => {
    const [x, z] = [xOf(m.weekday), zOf(m.week)];
    // The flight ends before it comes near a day of the last weeks, so the figure can stand right over it.
    return { ...m, x, z, foot: landAt(g, x, z), late: g.last - (m.week * 7 + m.weekday) < 28, under: false, seen: 0, half: 0, high: 0 };
  });

  const size = () => {
    [w, h] = [canvas.clientWidth, canvas.clientHeight];
    dpr = Math.min(window.devicePixelRatio || 1, 2.5, Math.sqrt(MOST_PIXELS / Math.max(1, w * h))) * scale;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    for (const m of stands) [m.half, m.high] = [m.name.offsetWidth / 2, m.name.offsetHeight + 8];
  };

  /** At the end of a dive, or of the climb back up. */
  const arrive = () => {
    now.lift = want.lift;
    const then = landed;
    landed = undefined;
    then?.();
  };

  /** Moves everything on by `dt` seconds. True while there is further to go. */
  const step = (dt: number): boolean => {
    const follow = (key: "week" | "turn", rate: number) => {
      const far = want[key] - now[key];
      now[key] = Math.abs(far) < 1e-4 ? want[key] : now[key] + far * (1 - Math.exp(-rate * dt));
      return now[key] !== want[key];
    };
    if (now.lift !== want.lift) {
      const by = dt / (want.lift ? DIVE : CLIMB);
      if (Math.abs(want.lift - now.lift) <= by) arrive();
      else now.lift += Math.sign(want.lift - now.lift) * by;
    }
    // Off as the dive levels out, slower as today comes near, and never with a jerk.
    const aim = cruising && now.lift > 0.8 ? Math.min(PACE, (end - now.week) * 1.1 + 0.05) : 0;
    pace += (aim - pace) * (1 - Math.exp(-(aim ? 1.2 : 6) * dt));
    if (aim < pace && (aim || pace < 0.01)) pace = aim;
    if (pace) {
      want.week = now.week = Math.min(end, now.week + pace * dt);
      if (now.week === end) {
        pace = 0;
        if (cruising) onArrive();
        cruising = false;
      }
    }
    return [follow("week", 7), follow("turn", 9), now.lift !== want.lift, cruising, pace].some(Boolean);
  };

  /** A name stands over its place while it can be seen: lower on its pole where the figure is in the way, or under its day at the end of the year. It is gone before it gets to the words at the foot. */
  const place = (view: View, dt: number): boolean => {
    const reach = mix(18, 60, view.above);
    foot = Math.abs(words.foot - foot) < 0.5 ? words.foot : mix(foot, words.foot, 1 - Math.exp(-6 * dt));
    let moving = foot !== words.foot;
    const standing = stands.map((m) => {
      const base = m.foot * view.tall;
      const top = base + m.tall * mix(1, 0.2, view.above);
      const [x, high, depth] = project(view, [m.x, top, m.z], w, h);
      const far = Math.hypot(m.x - view.eye[0], top - view.eye[1], m.z - view.eye[2]);
      const k = mix(clamp(10 / far, 0.78, 1.25), 0.85, view.above);
      const [half, tall] = [m.half * k, m.high * k];
      // Kept on the screen, while its pole stays where it is.
      const mid = w > 2 * half + 24 ? clamp(x, half + 12, w - half - 12) : w / 2;
      const ground = project(view, [m.x, base, m.z], w, h)[1];
      const over = Math.max(high, foot + tall + 8);
      const under = m.late && !!m.pole && ground - over <= (m.under ? 20 : 8);
      // It changes sides only while it can't be seen.
      if (m.seen <= 0.01) m.under = under;
      // How far under its day the name begins, clear of the figure.
      const drop = Math.max(8, foot + 8 - ground);
      const room = m.under ? drop < 70 : ground - over > (m.pole ? 8 : -3);
      const [from, to] = m.under ? [ground, ground + drop + tall] : [over - tall, over];
      return { m, x, y: m.under ? ground : over, look: m.under ? base + 0.1 : top, from, to, drop, room: room && m.under === under, ground, depth, far, k, half, mid };
    });
    const read: typeof standing = [];
    // The nearest first: a name that would lie over a nearer one waits for it to go by. At the end none goes by any more, so there the last weeks' come first.
    const last = end - now.week < 3;
    for (const it of standing.sort((a, b) => (last ? Number(b.m.late) - Number(a.m.late) : 0) || a.far - b.far)) {
      const { m, x, y, k, far, half, mid } = it;
      const clear = it.depth > 0.9 && x > 6 && x < w - 6 && it.to < words.floor && it.room && far > 2 && far < reach && view.tall > 0.5
        && !read.some((r) => Math.abs(r.mid - mid) < r.half + half && it.to > r.from && it.from < r.to)
        && !hidden(view, m.x, it.look, m.z);
      if (clear) read.push(it);
      // There or not: one that stayed faint would only look like a smudge. It takes its time to come, and less to go.
      const aim = Number(clear);
      m.seen = Math.abs(aim - m.seen) < 0.004 ? aim : mix(m.seen, aim, 1 - Math.exp(-(clear ? 4 : 8) * dt));
      moving ||= m.seen !== aim;
      m.el.style.visibility = m.seen > 0.01 ? "visible" : "hidden";
      if (m.seen <= 0.01) continue;
      m.el.style.opacity = m.seen.toFixed(3);
      m.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) scale(${k.toFixed(3)})`;
      m.el.style.zIndex = String(1000 - Math.round(far * 10));
      m.el.style.setProperty("--aside", `${((mid - x) / k).toFixed(1)}px`);
      m.el.toggleAttribute("data-under", m.under);
      m.el.style.setProperty("--drop", `${(it.drop / k).toFixed(1)}px`);
      if (m.pole) m.pole.style.height = `${Math.max(0, (m.under ? it.drop - 4 : it.ground - y) / k).toFixed(1)}px`;
    }
    return moving;
  };
  const hidden = ({ eye, tall, above }: View, x: number, y: number, z: number) => {
    for (let i = 1; above < 0.5 && i < 16; i++) {
      const t = i / 16;
      if (landAt(g, mix(eye[0], x, t), mix(eye[2], z, t)) * tall > mix(eye[1], y, t) + 0.05) return true;
    }
    return false;
  };

  const horizon = (view: View, dt: number): boolean => {
    const tops = Array.from({ length: 9 }, (_, i) => skyline(g, view, view.heading + (i - 4) * 0.075, h, 1.5));
    const line = mix(tops.reduce((a, b) => a + b) / tops.length, Math.min(...tops), 0.85);
    // Where the decimal point is, now and in a moment: behind a hill, 84.2 would read as 842.
    const views = pace ? [view, viewFrom(g, { ...now, week: Math.min(end, now.week + pace * 0.9) }, w, h, lie, sway)] : [view];
    const point = Math.min(...views.flatMap((v) => [-14, 0, 14].map((px) => skyline(g, v, towards(v, words.point + px, h), h, 0.7))));
    // Sinks slowly, and is quick to get out of a hill's way.
    const follow = (now: number, to: number) => mix(now, to, 1 - Math.exp(-(to < now ? 5 : 1.6) * dt));
    sky = sky ? { line: follow(sky.line, line), point: follow(sky.point, point) } : { line, point };
    return view.above < 1 && Math.max(Math.abs(line - sky.line), Math.abs(point - sky.point)) > 0.3;
  };

  const draw = (t: number) => {
    frame = 0;
    const ms = t - last;
    last = t;
    const sharper = sharp(ms);
    if (sharper !== scale) {
      scale = sharper;
      size();
    }
    const dt = clamp(ms / 1000, 0.001, 0.1);
    if (!w || !h) return;
    const moving = step(dt);
    const view = viewFrom(g, now, w, h, lie, sway);
    paint(view, canvas.width, canvas.height, dpr);
    const rising = horizon(view, dt);
    const day = clamp(Math.round(now.week * 7 + 3), g.first, g.last);
    words = onFrame({ week: now.week, day, gliding: pace > 0, still: !moving, above: view.above, sky: sky!.line, point: sky!.point, w, h });
    if (place(view, dt) || moving || rising) wake();
  };
  /** Draws until everything is still. */
  const wake = () => {
    if (frame || gl.isContextLost()) return;
    if (!last || performance.now() - last > 100) last = performance.now() - 16;
    frame = requestAnimationFrame(draw);
  };

  const lost = (e: Event) => {
    // Asks for it back: a phone takes it from an app left open behind others.
    e.preventDefault();
    cancelAnimationFrame(frame);
    frame = 0;
    // Nothing moves until then, and the way back to the map can't wait for it.
    arrive();
  };
  const found = () => {
    paint = painter(gl, g, land);
    wake();
  };
  canvas.addEventListener("webglcontextlost", lost);
  canvas.addEventListener("webglcontextrestored", found);
  // Drawn there and then: a canvas is blank from the moment its size changes.
  const redraw = () => {
    cancelAnimationFrame(frame);
    size();
    draw(performance.now());
  };
  const watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => (canvas.clientWidth !== w || canvas.clientHeight !== h) && redraw());
  watch?.observe(canvas);
  redraw();
  // Waits for the picture itself: a phone's first one takes a moment, and the map would fade into black.
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));

  return {
    go: (week, atOnce) => {
      cruising = false;
      pace = 0;
      want.week = clamp(week, from, end);
      if (atOnce) now.week = want.week;
      wake();
    },
    cruise: (on) => {
      cruising = on;
      wake();
    },
    turn: (by) => {
      want.turn = clamp(want.turn + by, -1.6, 1.6);
      wake();
    },
    level: () => {
      want.turn = 0;
      wake();
    },
    dive: (down, then) => {
      want.lift = Number(down);
      landed = then;
      if (!sway || now.lift === want.lift || gl.isContextLost()) arrive();
      wake();
    },
    stop: () => {
      watch?.disconnect();
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", found);
      cancelAnimationFrame(frame);
      // Given back now: a phone allows only a few at once.
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
