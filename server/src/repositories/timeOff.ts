import type { TimeOff } from "@dashboard/shared";
import { pool } from "../db/pool";
import { T } from "../config";

// created_at as an ISO string, as the type says (see nutritionTargets.ts).
const COLS = `id, user_id, start_date::text AS start_date, end_date::text AS end_date, reason,
              to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS created_at`;

export async function listTimeOff(userId: string): Promise<TimeOff[]> {
  const { rows } = await pool.query<TimeOff>(
    `SELECT ${COLS} FROM ${T.timeOff} WHERE user_id = $1 ORDER BY start_date`,
    [userId],
  );
  return rows;
}

export interface TimeOffInput {
  start_date: string;
  end_date: string;
  reason: string | null;
}

/** True when these days touch time off the user already has, other than `except`. */
async function overlaps(userId: string, o: TimeOffInput, except: string | null): Promise<boolean> {
  const { rows } = await pool.query(
    `SELECT 1 FROM ${T.timeOff}
      WHERE user_id = $1 AND start_date <= $3 AND end_date >= $2 AND ($4::uuid IS NULL OR id <> $4) LIMIT 1`,
    [userId, o.start_date, o.end_date, except],
  );
  return rows.length > 0;
}

export async function addTimeOff(userId: string, o: TimeOffInput): Promise<TimeOff | "overlap"> {
  if (await overlaps(userId, o, null)) return "overlap";
  const { rows } = await pool.query<TimeOff>(
    `INSERT INTO ${T.timeOff} (user_id, start_date, end_date, reason) VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id, start_date) DO NOTHING RETURNING ${COLS}`,
    [userId, o.start_date, o.end_date, o.reason],
  );
  return rows[0] ?? "overlap";
}

/** Null for another user's id. */
export async function updateTimeOff(userId: string, id: string, o: TimeOffInput): Promise<TimeOff | "overlap" | null> {
  if (await overlaps(userId, o, id)) return "overlap";
  const { rows } = await pool.query<TimeOff>(
    `UPDATE ${T.timeOff} SET start_date = $3, end_date = $4, reason = $5 WHERE user_id = $1 AND id = $2 RETURNING ${COLS}`,
    [userId, id, o.start_date, o.end_date, o.reason],
  );
  return rows[0] ?? null;
}

export async function deleteTimeOff(userId: string, id: string): Promise<boolean> {
  const { rowCount } = await pool.query(`DELETE FROM ${T.timeOff} WHERE user_id = $1 AND id = $2`, [userId, id]);
  return (rowCount ?? 0) > 0;
}
