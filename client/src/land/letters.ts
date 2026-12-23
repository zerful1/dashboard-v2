/** Mona Sans at its widest and heaviest, in ems. A canvas can't be trusted with a font's width axis, so the page never asks one. */
const WIDTH: Record<string, number> = {
  "0": 0.795, "1": 0.464, "2": 0.647, "3": 0.692, "4": 0.721, "5": 0.698, "6": 0.725, "7": 0.634, "8": 0.701, "9": 0.725,
  A: 0.871, B: 0.766, C: 0.838, D: 0.818, E: 0.71, F: 0.666, G: 0.877, H: 0.868, I: 0.323, J: 0.472, K: 0.867, L: 0.611, M: 1.024,
  N: 0.881, O: 0.871, P: 0.74, Q: 0.916, R: 0.807, S: 0.745, T: 0.684, U: 0.799, V: 0.877, W: 1.153, X: 0.87, Y: 0.834, Z: 0.699,
};
/** From the top of a line one em tall down to the feet of its letters. */
export const RISE = 0.88;

export interface Setting {
  letters: string[];
  /** Each letter's left edge, in px. */
  xs: number[];
  width: number;
  size: number;
}

/** Sets a name at a size, with `track` ems between its letters. */
export function setName(name: string, size: number, track: number): Setting {
  const letters = [...name.toUpperCase()];
  let x = 0;
  const xs = letters.map((c) => {
    const at = x;
    x += ((WIDTH[c] ?? 0.8) + track) * size;
    return at;
  });
  return { letters, xs, width: x, size };
}

/** The size at which a name fills `width`. */
export function sizeToFit(name: string, width: number, track: number): number {
  const at1 = setName(name, 1, track);
  return width / (at1.width - track);
}
