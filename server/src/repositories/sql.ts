/** A timestamptz selected as the text its Date becomes in JSON. ORDER BY must name the table, or it sorts by this text, to the millisecond. */
export const isoText = (column: string, name = column) => `to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS ${name}`;

const MAX_WORDS = 6;

/** A search's words as patterns for `~*`, each to start a word (`\m`): "oat" must not find "coated". */
export function wordStarts(q: string): string[] {
  // Typed text goes into a regex, so its metacharacters are escaped.
  const escaped = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return q.trim().split(/\s+/).filter(Boolean).slice(0, MAX_WORDS).map((word) => `\\m${escaped(word)}`);
}
