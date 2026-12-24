import type { ExerciseNote } from "@dashboard/shared";
import { pool } from "../db/pool";
import { T } from "../config";

export async function listNotes(userId: string): Promise<ExerciseNote[]> {
  const { rows } = await pool.query<ExerciseNote>(
    `SELECT exercise_name, note FROM ${T.exerciseNotes} WHERE user_id = $1 ORDER BY exercise_name`,
    [userId],
  );
  return rows;
}

/** Writes an exercise's one note; a blank one removes it. */
export async function saveNote(userId: string, { exercise_name, note }: ExerciseNote): Promise<void> {
  if (!note) {
    await pool.query(`DELETE FROM ${T.exerciseNotes} WHERE user_id = $1 AND exercise_name = $2`, [userId, exercise_name]);
    return;
  }
  await pool.query(
    `INSERT INTO ${T.exerciseNotes} (user_id, exercise_name, note) VALUES ($1, $2, $3)
     ON CONFLICT (user_id, exercise_name) DO UPDATE SET note = EXCLUDED.note`,
    [userId, exercise_name, note],
  );
}
