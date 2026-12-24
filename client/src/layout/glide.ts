/** Leaves at a finger's pace and settles without a stop: 2.25 times its own average speed at the start. */
const EASING = "cubic-bezier(.32,.72,0,1)";
const START_PACE = 2.25;
const GLIDE_MS = 320;

/**
 * Brings the strip of pages from `from` px to rest, then calls `done`; a glide or a finger that takes over keeps it waiting.
 * `speed` (px per ms) is the finger's, so the page goes on as fast as it was let go.
 */
export function glide(strip: HTMLElement | null, from: number, speed: number, done: () => void): void {
  if (!strip) return done();
  hold(strip);
  strip.style.transform = "";
  const own = speed * from < 0 ? (START_PACE * Math.abs(from)) / Math.abs(speed) : GLIDE_MS;
  const a = strip.animate?.([{ transform: `translateX(${from}px)` }, { transform: "none" }], {
    duration: Math.min(420, Math.max(220, own)),
    easing: EASING,
  });
  if (a) a.onfinish = done;
  else done();
}

/** Stops a glide part way, and says how far from rest it had got. */
export function hold(strip: HTMLElement | null): number {
  const running = strip?.getAnimations?.() ?? [];
  if (!strip || !running.length) return 0;
  const at = new DOMMatrixReadOnly(getComputedStyle(strip).transform).m41;
  running.forEach((a) => a.cancel());
  return at;
}
