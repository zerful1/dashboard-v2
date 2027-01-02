import { pool, withTransaction } from "../db/pool";
import { T } from "../config";
import type { LastTime, WorkoutSet } from "@dashboard/shared";
import { deleteFromSession, putBackSession, type SessionSnapshot } from "./sessions";

const COLS = `id, user_id, session_id, exercise_name, set_number,
              weight_kg::float8 AS weight_kg, reps, reps_left, reps_right, is_bodyweight`;

export async function listSets(userId: string, sessionId: string): Promise<WorkoutSet[]> {
  const { rows } = await pool.query<WorkoutSet>(
    `SELECT ${COLS} FROM ${T.workoutSets}
      WHERE user_id = $1 AND session_id = $2
      ORDER BY exercise_name, set_number`,
    [userId, sessionId],
  );
  return rows;
}

export interface SetInput {
  sessionId: string;
  exerciseName: string;
  setNumber: number;
  /** On a bodyweight set, the added weight: 0 is plain bodyweight. */
  weightKg: number;
  reps: number;
  /** Both or neither, on a single-sided set; `reps` must then be the lower. */
  repsLeft?: number | null;
  repsRight?: number | null;
  isBodyweight: boolean;
}

/** Insert or replace one set (UNIQUE makes it race-proof). Null for a new one whose number is taken by another: two screens can
 *  both be on set 1. The same set sent again, its answer lost, is no other. */
export async function upsertSet(userId: string, input: SetInput & { isNew?: boolean }): Promise<WorkoutSet | null> {
  const { rows } = await pool.query<WorkoutSet>(
    `INSERT INTO ${T.workoutSets} AS s
       (user_id, session_id, exercise_name, set_number, weight_kg, reps, reps_left, reps_right, is_bodyweight)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     ON CONFLICT (session_id, exercise_name, set_number)
       DO UPDATE SET weight_kg = EXCLUDED.weight_kg,
                     reps = EXCLUDED.reps,
                     reps_left = EXCLUDED.reps_left,
                     reps_right = EXCLUDED.reps_right,
                     is_bodyweight = EXCLUDED.is_bodyweight
       WHERE NOT $10 OR (s.weight_kg, s.reps, s.reps_left, s.reps_right, s.is_bodyweight)
             IS NOT DISTINCT FROM (EXCLUDED.weight_kg, EXCLUDED.reps, EXCLUDED.reps_left, EXCLUDED.reps_right, EXCLUDED.is_bodyweight)
     RETURNING ${COLS}`,
    [
      userId,
      input.sessionId,
      input.exerciseName,
      input.setNumber,
      input.weightKg,
      input.reps,
      input.repsLeft ?? null,
      input.repsRight ?? null,
      input.isBodyweight,
      input.isNew ?? false,
    ],
  );
  return rows[0] ?? null;
}

/** Takes the session with it when this was the last thing in it (deleteFromSession). */
export function deleteSet(userId: string, id: string): Promise<boolean> {
  return deleteFromSession(userId, T.workoutSets, id);
}

/** Undoes a delete; null when that set number has been logged again since, which must not be overwritten. */
export async function putBackSet(
  userId: string,
  session: SessionSnapshot,
  s: Omit<SetInput, "sessionId">,
): Promise<WorkoutSet | null> {
  return withTransaction(async (client) => {
    const sessionId = await putBackSession(client, userId, session);
    const { rows } = await client.query<WorkoutSet>(
      `INSERT INTO ${T.workoutSets}
         (user_id, session_id, exercise_name, set_number, weight_kg, reps, reps_left, reps_right, is_bodyweight)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (session_id, exercise_name, set_number) DO NOTHING
       RETURNING ${COLS}`,
      [
        userId, sessionId, s.exerciseName, s.setNumber, s.weightKg, s.reps,
        s.repsLeft ?? null, s.repsRight ?? null, s.isBodyweight,
      ],
    );
    return rows[0] ?? null;
  });
}

/** "Last time" per exercise: newest earlier session with a set of it on ANY day type (day_type is reused). */
export async function lastTimes(
  userId: string,
  names: string[],
  before: string,
): Promise<Record<string, LastTime>> {
  // One look per name (LATERAL). Joined to a list of latest sessions instead, Postgres could make that list again for
  // every set: it guesses one row for an account it has not counted yet, as after a restore, and the answer took minutes.
  const { rows } = await pool.query<WorkoutSet & { date: string }>(
    `SELECT s.id, s.user_id, s.session_id, s.exercise_name, s.set_number,
            s.weight_kg::float8 AS weight_kg, s.reps, s.reps_left, s.reps_right,
            s.is_bodyweight, latest.date::text AS date
       FROM (SELECT DISTINCT unnest($2::text[]) AS name) n
      CROSS JOIN LATERAL (
        SELECT x.session_id, ws.date
          FROM ${T.workoutSets} x
          JOIN ${T.workoutSessions} ws ON ws.id = x.session_id
         WHERE x.user_id = $1 AND ws.user_id = $1
           AND x.exercise_name = n.name
           AND ws.date < $3
         ORDER BY ws.date DESC, ws.created_at DESC
         LIMIT 1
      ) latest
       JOIN ${T.workoutSets} s
         ON s.session_id = latest.session_id AND s.exercise_name = n.name AND s.user_id = $1
      ORDER BY s.exercise_name, s.set_number`,
    [userId, names, before],
  );
  // A Map, since any name is allowed: in a plain object "constructor" is there before it is put there.
  const byName = new Map<string, LastTime>();
  for (const { date, ...set } of rows) {
    const last = byName.get(set.exercise_name) ?? { date, sets: [] };
    last.sets.push(set);
    byName.set(set.exercise_name, last);
  }
  return Object.fromEntries(byName);
}
