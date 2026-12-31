import { T } from "../config";

/** A timestamptz selected as the text its Date becomes in JSON. ORDER BY must name the table, or it sorts by this text, to the millisecond. */
export const isoText = (column: string, name = column) => `to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS ${name}`;

/** The user's own day of a timestamptz, as text, for a query whose $1 is the user. In UTC, something added just after a BST
 *  midnight would belong to the day before. */
export const localDay = (column: string) =>
  `(${column} AT TIME ZONE coalesce((SELECT timezone FROM ${T.profiles} WHERE user_id = $1), 'UTC'))::date::text`;

const MAX_WORDS = 6;

/** A search's words as patterns for `~*`, each to start a word (`\m`): "oat" must not find "coated". */
export function wordStarts(q: string): string[] {
  // Typed text goes into a regex, so its metacharacters are escaped.
  const escaped = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return q.trim().split(/\s+/).filter(Boolean).slice(0, MAX_WORDS).map((word) => `\\m${escaped(word)}`);
}
