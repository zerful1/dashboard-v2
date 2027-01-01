import { RESTORE_MAX_BYTES, type RestoreCounts, type RestoreResult, type RestoredTable } from "@dashboard/shared";

export interface PackedBody {
  body: BodyInit;
  gzipped: boolean;
  /** What goes over the wire, packed. */
  bytes: number;
}

export const TOO_LARGE = "This file is too large to restore";

/** Vercel's cap on a request body; over it, an error page the app can only call "Something went wrong". */
export const REQUEST_CAP_BYTES = 4_500_000;

/** The file's text if it is a dashboard download, else why not; size first so a video isn't read whole. */
export async function readDownload(file: File): Promise<{ text: string } | { refused: string }> {
  if (file.size > RESTORE_MAX_BYTES) return { refused: TOO_LARGE };
  const text = await file.text();
  try {
    const parsed: unknown = JSON.parse(text);
    if ((parsed as { format?: unknown } | null)?.format === "dashboard-export") return { text };
  } catch {
    // Not JSON: not a download either.
  }
  return { refused: "This isn't a dashboard download" };
}

/** Gzipped to stay far under Vercel's 4.5 MB cap; plain without CompressionStream; the server takes both. */
export async function packBody(text: string): Promise<PackedBody> {
  if (typeof CompressionStream === "undefined") return { body: text, gzipped: false, bytes: new Blob([text]).size };
  const stream = new Response(text).body!.pipeThrough(new CompressionStream("gzip"));
  const blob = await new Response(stream).blob();
  return { body: blob, gzipped: true, bytes: blob.size };
}

/** Why a packed file would be refused, or null; plain (Safari before 16.4) a few MB can exceed the cap. */
export function cantSend({ bytes, gzipped }: PackedBody): string | null {
  if (bytes <= REQUEST_CAP_BYTES) return null;
  return gzipped ? TOO_LARGE : "This browser can't send a file this large. Try an up-to-date browser.";
}

const counted = (one: string, many: string) => (n: number) => `${n} ${n === 1 ? one : many}`;

/** The sheet's order: weight, then gym, food, goals and habits, each parent before its children. */
const LABELS: [RestoredTable, (n: number) => string][] = [
  ["body_weight", (n) => `Weigh-ins ${n}`],
  ["profiles", counted("body detail", "body details")],
  ["workout_split", counted("split", "splits")],
  ["exercises", counted("exercise", "exercises")],
  ["workout_sessions", (n) => `Gym sessions ${n}`],
  ["workout_sets", counted("set", "sets")],
  ["cardio_entries", counted("cardio entry", "cardio entries")],
  ["food_items", (n) => `Foods ${n}`],
  ["food_log_entries", counted("food entry", "food entries")],
  ["nutrition_targets", (n) => `Targets ${n}`],
  ["goals", (n) => `Goals ${n}`],
  ["habits", (n) => `Habits ${n}`],
  ["habit_completions", counted("tick", "ticks")],
  ["time_off", (n) => `Time off ${n}`],
  ["exercise_notes", (n) => `Machine notes ${n}`],
  ["exercise_muscles", (n) => `Muscle choices ${n}`],
];

/** "Weigh-ins 2", "18 sets", …: what a restore adds, zeros left out. */
export function missingParts(c: RestoreCounts): string[] {
  return LABELS.filter(([t]) => c[t] > 0).map(([t, label]) => label(c[t]));
}

export function total(c: RestoreCounts): number {
  return Object.values(c).reduce((sum, n) => sum + n, 0);
}

const KEPT: Record<RestoreResult["kept"][number], string> = { workout_split: "split", exercises: "exercises", profiles: "body details" };

/** "Your split stays as it is now": what the account's own stood in the way of, or null. */
export function staysLine(kept: RestoreResult["kept"]): string | null {
  const names = kept.map((k) => KEPT[k]);
  const last = names.pop();
  if (last === undefined) return null;
  if (names.length === 0 && last === KEPT.workout_split) return "Your split stays as it is now";
  return `Your ${names.length > 0 ? `${names.join(", ")} and ${last}` : last} stay as they are now`;
}
