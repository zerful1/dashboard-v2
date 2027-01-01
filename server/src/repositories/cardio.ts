import { pool, withTransaction } from "../db/pool";
import { T } from "../config";
import { isoText } from "./sql";
import type { CardioEntry } from "@dashboard/shared";
import { Conflict } from "../errors";
import { deleteFromSession, putBackSession, type SessionSnapshot } from "./sessions";

const COLS = `id, user_id, session_id, exercise,
              distance_miles::float8 AS distance_miles, duration_minutes,
              speed::float8 AS speed, incline::float8 AS incline, calories_burned, ${isoText("created_at")}`;

/** Sent again because its answer was lost: the entry already there is the answer. No row back means the id is another entry's. */
const KEPT_ONCE = `ON CONFLICT (id) DO UPDATE SET id = EXCLUDED.id WHERE (c.user_id, c.exercise) = (EXCLUDED.user_id, EXCLUDED.exercise)`;

export interface CardioFields {
  exercise: string;
  distance_miles: number | null;
  duration_minutes: number | null;
  speed: number | null;
  incline: number | null;
  calories_burned: number | null;
}

export async function listCardio(userId: string, sessionId: string): Promise<CardioEntry[]> {
  const { rows } = await pool.query<CardioEntry>(
    `SELECT ${COLS} FROM ${T.cardioEntries} c
      WHERE user_id = $1 AND session_id = $2 ORDER BY c.created_at NULLS FIRST, id`,
    [userId, sessionId],
  );
  return rows;
}

export async function addCardio(
  userId: string,
  sessionId: string,
  f: CardioFields & { id?: string },
): Promise<CardioEntry> {
  const { rows } = await pool.query<CardioEntry>(
    `INSERT INTO ${T.cardioEntries} AS c
       (user_id, session_id, exercise, distance_miles, duration_minutes, speed, incline, calories_burned, id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,COALESCE($9::uuid, gen_random_uuid())) ${KEPT_ONCE} RETURNING ${COLS}`,
    [
      userId,
      sessionId,
      f.exercise,
      f.distance_miles,
      f.duration_minutes,
      f.speed,
      f.incline,
      f.calories_burned,
      f.id ?? null,
    ],
  );
  if (!rows[0]) throw new Conflict();
  return rows[0];
}

/** Undoes a delete under its old id, or a restore would add it again; created_at orders the list (null on old entries). */
export async function putBackCardio(
  userId: string,
  session: SessionSnapshot,
  f: CardioFields & { id: string; created_at: string | null },
): Promise<CardioEntry> {
  return withTransaction(async (client) => {
    const sessionId = await putBackSession(client, userId, session);
    const { rows } = await client.query<CardioEntry>(
      `INSERT INTO ${T.cardioEntries} AS c
         (user_id, session_id, exercise, distance_miles, duration_minutes, speed, incline, calories_burned, created_at, id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ${KEPT_ONCE} RETURNING ${COLS}`,
      [
        userId, sessionId, f.exercise, f.distance_miles, f.duration_minutes, f.speed, f.incline, f.calories_burned,
        f.created_at, f.id,
      ],
    );
    if (!rows[0]) throw new Conflict();
    return rows[0];
  });
}

/** Every field is replaced; null when nothing matched, so the route answers 404 for missing or foreign. */
export async function updateCardio(
  userId: string,
  id: string,
  f: CardioFields,
): Promise<CardioEntry | null> {
  const { rows } = await pool.query<CardioEntry>(
    `UPDATE ${T.cardioEntries}
        SET exercise = $3, distance_miles = $4, duration_minutes = $5,
            speed = $6, incline = $7, calories_burned = $8
      WHERE user_id = $1 AND id = $2
      RETURNING ${COLS}`,
    [
      userId,
      id,
      f.exercise,
      f.distance_miles,
      f.duration_minutes,
      f.speed,
      f.incline,
      f.calories_burned,
    ],
  );
  return rows[0] ?? null;
}

/** Takes the session with it when this was the last thing in it (deleteFromSession). */
export function deleteCardio(userId: string, id: string): Promise<boolean> {
  return deleteFromSession(userId, T.cardioEntries, id);
}
