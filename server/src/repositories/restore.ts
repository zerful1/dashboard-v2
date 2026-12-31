import type { PoolClient } from "pg";
import { RESTORED_TABLES, type RestoreCounts, type RestoredTable } from "@dashboard/shared";
import { withTransaction } from "../db/pool";
import { T } from "../config";

type Row = Record<string, unknown>;

/** Settings and the template, where the current ones win. */
export const NOT_RESTORED = ["profiles", "workout_split", "exercises"] as const;

const REF: Record<RestoredTable, string> = {
  body_weight: T.bodyWeight,
  nutrition_targets: T.nutritionTargets,
  food_items: T.foodItems,
  food_log_entries: T.foodLogEntries,
  workout_sessions: T.workoutSessions,
  workout_sets: T.workoutSets,
  cardio_entries: T.cardioEntries,
  goals: T.goals,
  habits: T.habits,
  habit_completions: T.habitCompletions,
  time_off: T.timeOff,
  exercise_notes: T.exerciseNotes,
  exercise_muscles: T.exerciseMuscles,
};

/** How an already-held parent is recognised: the clash its unique constraint would refuse (habits: id only). */
const NATURAL_KEY = {
  workout_sessions: "m.date = f.date AND m.day_type = f.day_type",
  food_items: "f.external_id IS NOT NULL AND m.external_source = f.external_source AND m.external_id = f.external_id",
  habits: "false",
};
type Parent = keyof typeof NATURAL_KEY;

/** A child's parent column and what happens if the parent isn't the user's: sets, ticks drop; food lost. */
const CHILD: Partial<Record<RestoredTable, { column: string; parent: Parent; orphan: "drop" | "null" }>> = {
  food_log_entries: { column: "food_item_id", parent: "food_items", orphan: "null" },
  workout_sets: { column: "session_id", parent: "workout_sessions", orphan: "drop" },
  cardio_entries: { column: "session_id", parent: "workout_sessions", orphan: "drop" },
  habit_completions: { column: "habit_id", parent: "habits", orphan: "drop" },
};

/** Moves missing habits after existing ones in file order, since renumbering the account's habits would change it. */
async function afterCurrentHabits(client: PoolClient, userId: string, rows: Row[]): Promise<Row[]> {
  const { rows: mine } = await client.query<{ id: string; sort_order: number }>(
    `SELECT id, sort_order FROM ${T.habits} WHERE user_id = $1`,
    [userId],
  );
  const have = new Set(mine.map((h) => h.id));
  const top = Math.max(...mine.map((h) => h.sort_order));
  const low = Math.min(...rows.filter((r) => !have.has(String(r.id))).map((r) => Number(r.sort_order)));
  // Not a clash (or nothing to compare, or a value Postgres will refuse anyway).
  if (!(low <= top)) return rows;
  return rows.map((r) => ({ ...r, sort_order: Number(r.sort_order) + top - low + 1 }));
}

/** Thrown at the end of a preview so its transaction rolls back, carrying what it counted. */
class DryRun extends Error {
  constructor(readonly counts: RestoreCounts) {
    super("dry run");
  }
}

/** Maps each parent id the children name to the user's own row (same id or natural-key clash), else none. */
async function parentMap(
  client: PoolClient,
  userId: string,
  parent: Parent,
  fileParents: Row[],
  refs: string[],
): Promise<Map<string, string>> {
  if (refs.length === 0) return new Map();
  const byId = new Map(fileParents.map((p) => [String(p.id), p]));
  const rows = refs.map((id) => byId.get(id) ?? { id });
  const ref = REF[parent];
  const { rows: found } = await client.query<{ file_id: string; mine: string }>(
    `SELECT DISTINCT ON (f.id) f.id AS file_id, m.id AS mine
       FROM jsonb_populate_recordset(NULL::${ref}, $2::jsonb) f
       JOIN ${ref} m ON m.user_id = $1 AND (m.id = f.id OR (${NATURAL_KEY[parent]}))
      ORDER BY f.id, (m.id = f.id) DESC`,
    [userId, JSON.stringify(rows)],
  );
  return new Map(found.map((r) => [r.file_id, r.mine]));
}

/** Adds back rows the account lacks, changing nothing it has, in one transaction; `dryRun` rolls back. */
export async function restoreUserData(
  userId: string,
  tables: Record<string, Row[]>,
  opts: { dryRun: boolean },
): Promise<RestoreCounts> {
  try {
    return await withTransaction(async (client) => {
      const counts = {} as RestoreCounts;
      for (const table of RESTORED_TABLES) {
        let rows: Row[] = (tables[table] ?? []).map((r) => ({ ...r, user_id: userId }));
        if (table === "habits") rows = await afterCurrentHabits(client, userId, rows);
        const child = CHILD[table];
        if (child) {
          const refs = [...new Set(rows.map((r) => r[child.column]).filter((v): v is string => typeof v === "string"))];
          const map = await parentMap(client, userId, child.parent, tables[child.parent] ?? [], refs);
          rows = rows.flatMap((r) => {
            const to = map.get(r[child.column] as string);
            if (to) return [{ ...r, [child.column]: to }];
            return child.orphan === "drop" ? [] : [{ ...r, [child.column]: null }];
          });
        }
        if (rows.length === 0) {
          counts[table] = 0;
          continue;
        }
        // Two spells can't overlap and no constraint says so: one row at a time, so each sees those before it.
        const off = table === "time_off";
        counts[table] = 0;
        for (const batch of off ? rows.map((r) => [r]) : [rows]) {
          const res = await client.query(
            `INSERT INTO ${REF[table]}
             SELECT * FROM jsonb_populate_recordset(NULL::${REF[table]}, $1::jsonb) f
             ${off ? `WHERE NOT EXISTS (SELECT 1 FROM ${T.timeOff} t
                        WHERE t.user_id = f.user_id AND t.start_date <= f.end_date AND t.end_date >= f.start_date)` : ""}
             ON CONFLICT DO NOTHING
             RETURNING 1`,
            [JSON.stringify(batch)],
          );
          counts[table] += res.rowCount ?? 0;
        }
      }
      if (opts.dryRun) throw new DryRun(counts);
      return counts;
    });
  } catch (err) {
    if (err instanceof DryRun) return err.counts;
    throw err;
  }
}
