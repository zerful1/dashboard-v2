/** Lower case at the widest and heaviest type, tracked tight, averages a little under this many ems a letter. */
const LETTER = 0.72;
const LINE = 0.9;

/** How many lines the words take where one holds this many letters. */
function linesOf(words: readonly string[], letters: number): number {
  let lines = 1;
  let used = 0;
  for (const { length } of words) {
    if (used && used + 1 + length > letters) [lines, used] = [lines + 1, 0];
    used += used ? 1 + length : length;
  }
  return lines;
}

/**
 * A size for someone's own words (a day's name): as big as `max`, smaller when the longest wouldn't fit `width`, or when they
 * would be taller than two lines at that size. "Legs and abs and a bit of arms" took the whole of a phone's screen.
 */
export function fitWord(name: string, width: number, max: number): number {
  const words = name.trim().split(/\s+/);
  const longest = Math.max(1, ...words.map((w) => w.length));
  let size = Math.min(max, Math.floor(width / (longest * LETTER)));
  while (size > 12 && linesOf(words, Math.floor(width / (size * LETTER))) * size * LINE > 2 * max * LINE) size--;
  return size;
}
