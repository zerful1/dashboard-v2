/** A size for someone's own word (a day's name) at the widest type: as big as `max`, smaller when it wouldn't fit `width`. */
export function fitWord(word: string, width: number, max: number): number {
  const longest = Math.max(1, ...word.split(/\s+/).map((w) => w.length));
  // Lower case at the heaviest weight, tracked tight, averages a little under this many ems a letter.
  return Math.min(max, Math.floor(width / (longest * 0.72)));
}
