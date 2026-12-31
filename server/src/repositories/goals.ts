import { pool } from "../db/pool";
import { T } from "../config";
import { isoText } from "./sql";
import { MAX_LIFT_GOALS, PROJECTION_RULES, type Goal, type ProjectionPoint } from "@dashboard/shared";

const COLS = `id, user_id, kind, exercise_name, target_kg::float8 AS target_kg,
              start_kg::float8 AS start_kg,
              ${isoText("created_at")}`;

export async function listGoals(userId: string): Promise<Goal[]> {
  const { rows } = await pool.query<Goal>(
    `SELECT ${COLS} FROM ${T.goals} g WHERE user_id = $1 ORDER BY kind DESC, g.created_at`,
    [userId],
  );
  return rows;
}

/** One per user: setting it again replaces the target and re-reads the start, the average of the last 7 days (the figure
 *  progress is counted in, trendFit), or of the week up to the newest weigh-in when they hold none. */
export async function setWeightGoal(userId: string, targetKg: number, today: string | null = null): Promise<Goal> {
  const { rows } = await pool.query<Goal>(
    `INSERT INTO ${T.goals} (user_id, kind, exercise_name, target_kg, start_kg)
     VALUES ($1, 'weight', NULL, $2,
             coalesce(
               (SELECT round(avg(weight_kg), 1) FROM ${T.bodyWeight} WHERE user_id = $1 AND date > $3::date - 7 AND date <= $3),
               (SELECT round(avg(weight_kg), 1) FROM ${T.bodyWeight}
                 WHERE user_id = $1 AND date > (SELECT max(date) - 7 FROM ${T.bodyWeight} WHERE user_id = $1))))
     ON CONFLICT (user_id, kind, (coalesce(exercise_name, '')))
       DO UPDATE SET target_kg = EXCLUDED.target_kg, start_kg = EXCLUDED.start_kg
     RETURNING ${COLS}`,
    [userId, targetKg, today],
  );
  return rows[0]!;
}

/** A goal set before any weigh-in has no start; the first weigh-in after it becomes the start. */
export async function fillWeightGoalStart(userId: string, weightKg: number): Promise<void> {
  await pool.query(
    `UPDATE ${T.goals} SET start_kg = $2 WHERE user_id = $1 AND kind = 'weight' AND start_kg IS NULL`,
    [userId, weightKg],
  );
}

/** One per lift: setting it again replaces the target, as the weight goal does. Its start is the best of the weeks it is
 *  judged by, or of any time when they hold none: from an old best, long since lost, the way there would look nearly done. */
export async function addLiftGoal(
  userId: string,
  exerciseName: string,
  targetKg: number,
  today: string | null = null,
): Promise<Goal | "full"> {
  const count = await pool.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM ${T.goals} WHERE user_id = $1 AND kind = 'lift' AND exercise_name <> $2`,
    [userId, exerciseName],
  );
  if (count.rows[0]!.n >= MAX_LIFT_GOALS) return "full";
  const { rows } = await pool.query<Goal>(
    `INSERT INTO ${T.goals} (user_id, kind, exercise_name, target_kg, start_kg)
     VALUES ($1, 'lift', $2, $3,
             (SELECT coalesce(max(w.weight_kg) FILTER (WHERE s.date > $4::date - ${PROJECTION_RULES.lift.windowDays} AND s.date <= $4), max(w.weight_kg))
                FROM ${T.workoutSets} w JOIN ${T.workoutSessions} s ON s.id = w.session_id
               WHERE w.user_id = $1 AND s.user_id = $1 AND w.exercise_name = $2 AND NOT w.is_bodyweight))
     ON CONFLICT (user_id, kind, (coalesce(exercise_name, '')))
       DO UPDATE SET target_kg = EXCLUDED.target_kg, start_kg = EXCLUDED.start_kg
     RETURNING ${COLS}`,
    [userId, exerciseName, targetKg, today],
  );
  return rows[0]!;
}

/** Undo: a removed goal, with the start it had. Null when one has been set in its place since, or the lifts are full. */
export async function putBackGoal(
  userId: string,
  g: Pick<Goal, "kind" | "exercise_name" | "target_kg" | "start_kg" | "created_at">,
): Promise<Goal | null> {
  const { rows } = await pool.query<Goal>(
    `INSERT INTO ${T.goals} (user_id, kind, exercise_name, target_kg, start_kg, created_at)
     SELECT $1::uuid, $2::text, $3::text, $4::numeric, $5::numeric, $6::timestamptz
      WHERE $2::text = 'weight' OR (SELECT count(*) FROM ${T.goals} WHERE user_id = $1 AND kind = 'lift') < $7
     ON CONFLICT (user_id, kind, (coalesce(exercise_name, ''))) DO NOTHING
     RETURNING ${COLS}`,
    [userId, g.kind, g.exercise_name, g.target_kg, g.start_kg, g.created_at, MAX_LIFT_GOALS],
  );
  return rows[0] ?? null;
}

export async function deleteGoal(userId: string, id: string): Promise<boolean> {
  const res = await pool.query(`DELETE FROM ${T.goals} WHERE user_id = $1 AND id = $2`, [userId, id]);
  return (res.rowCount ?? 0) > 0;
}

/** Weigh-ins after `from`, up to and including `to`. */
export async function weightPoints(userId: string, from: string, to: string): Promise<ProjectionPoint[]> {
  const { rows } = await pool.query<ProjectionPoint>(
    `SELECT date::text AS date, weight_kg::float8 AS value FROM ${T.bodyWeight}
      WHERE user_id = $1 AND date > $2 AND date <= $3 ORDER BY date`,
    [userId, from, to],
  );
  return rows;
}

/** Each date's heaviest weighted set of one exercise: two sessions on a day count once. */
export async function liftPoints(
  userId: string,
  exerciseName: string,
  from: string,
  to: string,
): Promise<ProjectionPoint[]> {
  const { rows } = await pool.query<ProjectionPoint>(
    `SELECT s.date::text AS date, max(w.weight_kg)::float8 AS value
       FROM ${T.workoutSets} w JOIN ${T.workoutSessions} s ON s.id = w.session_id
      WHERE w.user_id = $1 AND s.user_id = $1 AND w.exercise_name = $2 AND NOT w.is_bodyweight
        AND s.date > $3 AND s.date <= $4
      GROUP BY s.date ORDER BY s.date`,
    [userId, exerciseName, from, to],
  );
  return rows;
}
