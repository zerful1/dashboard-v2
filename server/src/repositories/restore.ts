import type { PoolClient } from "pg";
import { RESTORED_TABLES, type RestoreCounts, type RestoreResult, type RestoredTable } from "@dashboard/shared";
import { withTransaction } from "../db/pool";
import { T } from "../config";

type Row = Record<string, unknown>;

/** A table the download holds that a restore never brings back goes here; none does today. */
export const NOT_RESTORED: readonly string[] = [];

/** The only fields a restore takes from the profile, and only into empty ones. */
const BODY_DETAILS = ["height_cm", "birth_year", "sex", "activity_level"] as const;

const REF: Record<RestoredTable, string> = {
  profiles: T.profiles,
  workout_split: T.workoutSplit,
  exercises: T.exercises,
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

/** Fills the account's empty body details from the file's, and says how many it filled. */
async function fillBodyDetails(client: PoolClient, userId: string, file: Row): Promise<number> {
  const { rows } = await client.query<Row>(
    `SELECT ${BODY_DETAILS.join(", ")} FROM ${T.profiles} WHERE user_id = $1 FOR UPDATE`,
    [userId],
  );
  const fill = BODY_DETAILS.filter((k) => rows[0]?.[k] === null && file[k] != null);
  if (fill.length > 0) {
    await client.query(
      `UPDATE ${T.profiles} SET ${fill.map((k, i) => `${k} = $${i + 2}`).join(", ")}, updated_at = now() WHERE user_id = $1`,
      [userId, ...fill.map((k) => file[k])],
    );
  }
  return fill.length;
}

/** Whether the account has its own split, exercises or body details that aren't the file's; exercises by name and order. */
async function differs(client: PoolClient, userId: string, table: RestoreResult["kept"][number], rows: Row[]) {
  const ref = REF[table];
  const theirs = `jsonb_populate_recordset(NULL::${ref}, $2::jsonb)`;
  const list = "jsonb_agg(jsonb_build_array(day_type, exercise_name) ORDER BY day_type, sort_order, id)";
  const other = (columns: readonly string[]) =>
    `SELECT EXISTS (SELECT 1 FROM ${ref} m, ${theirs} f WHERE m.user_id = $1 AND (${columns.map((c) => `m.${c} <> f.${c}`).join(" OR ")})) AS differs`;
  const sql =
    table !== "exercises"
      ? other(table === "profiles" ? BODY_DETAILS : ["config"])
      : `SELECT mine.list IS NOT NULL AND mine.list IS DISTINCT FROM file.list AS differs
           FROM (SELECT ${list} AS list FROM ${ref} WHERE user_id = $1) mine, (SELECT ${list} AS list FROM ${theirs}) file`;
  const res = await client.query<{ differs: boolean }>(sql, [userId, JSON.stringify(rows)]);
  return res.rows[0]!.differs;
}

/** Thrown at the end of a preview so its transaction rolls back, carrying what it counted. */
class DryRun extends Error {
  constructor(readonly result: RestoreResult) {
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

/** Adds back what the account lacks, changing nothing it has, in one transaction; `dryRun` rolls back. */
export async function restoreUserData(
  userId: string,
  tables: Record<string, Row[]>,
  opts: { dryRun: boolean },
): Promise<RestoreResult> {
  try {
    return await withTransaction(async (client) => {
      const counts = {} as RestoreCounts;
      for (const table of RESTORED_TABLES) {
        let rows: Row[] = (tables[table] ?? []).map((r) => ({ ...r, user_id: userId }));
        if (table === "profiles") {
          counts[table] = rows[0] ? await fillBodyDetails(client, userId, rows[0]) : 0;
          continue;
        }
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
        // Exercises come back only to an account with none, never merged; one statement, so its own rows don't count.
        const only = off
          ? `WHERE NOT EXISTS (SELECT 1 FROM ${T.timeOff} t
                WHERE t.user_id = f.user_id AND t.start_date <= f.end_date AND t.end_date >= f.start_date)`
          : table === "exercises"
            ? `WHERE NOT EXISTS (SELECT 1 FROM ${T.exercises} e WHERE e.user_id = f.user_id)`
            : "";
        counts[table] = 0;
        for (const batch of off ? rows.map((r) => [r]) : [rows]) {
          const res = await client.query(
            `INSERT INTO ${REF[table]}
             SELECT * FROM jsonb_populate_recordset(NULL::${REF[table]}, $1::jsonb) f
             ${only}
             ON CONFLICT DO NOTHING
             RETURNING 1`,
            [JSON.stringify(batch)],
          );
          counts[table] += res.rowCount ?? 0;
        }
      }
      const kept: RestoreResult["kept"] = [];
      for (const table of ["workout_split", "exercises", "profiles"] as const) {
        const rows = tables[table] ?? [];
        // Of the body details, some can be filled and others stay.
        if ((counts[table] === 0 || table === "profiles") && rows.length > 0 && (await differs(client, userId, table, rows))) kept.push(table);
      }
      const result = { added: counts, kept };
      if (opts.dryRun) throw new DryRun(result);
      // Counted now, not when Postgres gets round to it: until then it plans for one row, and Gym's last times took 20 s.
      const grown = RESTORED_TABLES.filter((t) => counts[t] > 0);
      if (grown.length > 0) await client.query(`ANALYZE ${grown.map((t) => REF[t]).join(", ")}`);
      return result;
    });
  } catch (err) {
    if (err instanceof DryRun) return err.result;
    throw err;
  }
}
