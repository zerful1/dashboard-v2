import type { ExerciseMuscles, Worked } from "@dashboard/shared";
import { pool } from "../db/pool";
import { T } from "../config";

export async function listMuscles(userId: string): Promise<ExerciseMuscles[]> {
  const { rows } = await pool.query<ExerciseMuscles>(
    `SELECT exercise_name, main, also FROM ${T.exerciseMuscles} WHERE user_id = $1 ORDER BY exercise_name`,
    [userId],
  );
  return rows;
}

/** Writes what an exercise works; null removes it, while two empty lists are an answer and are kept. */
export async function saveMuscles(userId: string, { exercise_name, works }: { exercise_name: string; works: Worked | null }): Promise<void> {
  if (!works) {
    await pool.query(`DELETE FROM ${T.exerciseMuscles} WHERE user_id = $1 AND exercise_name = $2`, [userId, exercise_name]);
    return;
  }
  await pool.query(
    `INSERT INTO ${T.exerciseMuscles} (user_id, exercise_name, main, also) VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id, exercise_name) DO UPDATE SET main = EXCLUDED.main, also = EXCLUDED.also`,
    [userId, exercise_name, works.main, works.also],
  );
}
