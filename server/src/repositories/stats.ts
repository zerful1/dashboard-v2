import { pool } from "../db/pool";
import { T } from "../config";
import type { LiftSetRow, SetCounts } from "@dashboard/shared";

/** Every set, or one exercise's, with its session's date, oldest first; the rule lives in shared. */
export async function liftRows(userId: string, exerciseName?: string): Promise<LiftSetRow[]> {
  const { rows } = await pool.query<LiftSetRow>(
    `SELECT s.session_id, ws.date::text AS date, ws.day_name, s.exercise_name, s.set_number,
            s.weight_kg::float8 AS weight_kg, s.reps, s.reps_left, s.reps_right, s.is_bodyweight
       FROM ${T.workoutSets} s
       JOIN ${T.workoutSessions} ws ON ws.id = s.session_id
      WHERE s.user_id = $1 AND ws.user_id = $1
        AND ($2::text IS NULL OR s.exercise_name = $2)
      ORDER BY ws.date ASC, s.set_number ASC`,
    [userId, exerciseName ?? null],
  );
  return rows;
}

/** Each day's sets of each exercise since a date; `first` is over all history, so an average knows where to start. */
export async function setCounts(userId: string, since: string): Promise<SetCounts> {
  const [first, days] = await Promise.all([
    pool.query<{ first: string | null }>(
      `SELECT min(ws.date)::text AS first
         FROM ${T.workoutSets} s
         JOIN ${T.workoutSessions} ws ON ws.id = s.session_id
        WHERE s.user_id = $1 AND ws.user_id = $1`,
      [userId],
    ),
    pool.query<SetCounts["days"][number]>(
      `SELECT ws.date::text AS date, s.exercise_name, count(*)::int AS sets
         FROM ${T.workoutSets} s
         JOIN ${T.workoutSessions} ws ON ws.id = s.session_id
        WHERE s.user_id = $1 AND ws.user_id = $1 AND ws.date >= $2
        GROUP BY ws.date, s.exercise_name
        ORDER BY ws.date, s.exercise_name`,
      [userId, since],
    ),
  ]);
  return { first: first.rows[0]!.first, days: days.rows };
}

/** Distinct exercise names from HISTORY, not the template: pruned exercises must stay reachable in stats. */
export async function historyExerciseNames(userId: string): Promise<string[]> {
  const { rows } = await pool.query<{ exercise_name: string }>(
    `SELECT DISTINCT exercise_name FROM ${T.workoutSets}
      WHERE user_id = $1 ORDER BY exercise_name`,
    [userId],
  );
  return rows.map((r) => r.exercise_name);
}
