import { pool } from "../db/pool";
import { T } from "../config";
import type { LiftSetRow, WorkoutSet, CardioEntry, SetCounts } from "@dashboard/shared";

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

export interface SessionDetail {
  sets: WorkoutSet[];
  cardio: CardioEntry[];
}

export async function sessionDetail(
  userId: string,
  sessionId: string,
): Promise<SessionDetail> {
  const [sets, cardio] = await Promise.all([
    pool.query<WorkoutSet>(
      `SELECT id, user_id, session_id, exercise_name, set_number,
              weight_kg::float8 AS weight_kg, reps, reps_left, reps_right, is_bodyweight
         FROM ${T.workoutSets}
        WHERE user_id = $1 AND session_id = $2
        ORDER BY exercise_name, set_number`,
      [userId, sessionId],
    ),
    pool.query<CardioEntry>(
      `SELECT id, user_id, session_id, exercise,
              distance_miles::float8 AS distance_miles, duration_minutes,
              speed::float8 AS speed, incline::float8 AS incline, calories_burned
         FROM ${T.cardioEntries}
        WHERE user_id = $1 AND session_id = $2
        ORDER BY created_at NULLS FIRST, id`,
      [userId, sessionId],
    ),
  ]);
  return { sets: sets.rows, cardio: cardio.rows };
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
