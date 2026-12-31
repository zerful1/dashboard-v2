import { bestStreak, habitStreak, shiftISO, MAX_HABITS, type Habit, type HabitMonth, type HabitSummary } from "@dashboard/shared";
import { pool, withTransaction } from "../db/pool";
import { Conflict } from "../errors";
import { T } from "../config";
import { isoText, localDay } from "./sql";
import { listTimeOff } from "./timeOff";

const COLS = `id, user_id, name, emoji, per_week, sort_order,
              ${isoText("created_at")}`;

/** Each habit with its streak and its days in the strip, both counted from the caller's `today`. */
export async function listHabits(userId: string, today: string): Promise<HabitSummary[]> {
  const habits = await pool.query<Habit & { created: string }>(
    `SELECT ${COLS}, ${localDay("h.created_at")} AS created FROM ${T.habits} h WHERE user_id = $1 ORDER BY sort_order, h.created_at`,
    [userId],
  );
  // Every date up to today, not just the strip: a streak can run back months.
  const days = await pool.query<{ habit_id: string; date: string }>(
    `SELECT habit_id, completed_date::text AS date FROM ${T.habitCompletions}
      WHERE user_id = $1 AND completed_date <= $2::date`,
    [userId, today],
  );
  const off = await listTimeOff(userId);
  const from = shiftISO(today, -6);
  return habits.rows.map((h) => {
    const dates = days.rows.filter((d) => d.habit_id === h.id).map((d) => d.date);
    return { ...h, streak: habitStreak(dates, h.per_week, today, off, h.created), recent: dates.filter((d) => d >= from).sort() };
  });
}

/** One habit's days in `month` ('YYYY-MM') up to `today`, with its best streak. Null for another user's habit. */
export async function habitMonth(userId: string, id: string, month: string, today: string): Promise<HabitMonth | null> {
  // The whole history, not the month: the best streak can be years back.
  const { rows } = await pool.query<{ per_week: number | null; created: string; dates: string[] }>(
    `SELECT h.per_week, ${localDay("h.created_at")} AS created,
            ARRAY(SELECT c.completed_date::text FROM ${T.habitCompletions} c
                   WHERE c.habit_id = h.id AND c.user_id = $1 AND c.completed_date <= $3::date
                   ORDER BY c.completed_date) AS dates
       FROM ${T.habits} h WHERE h.id = $2 AND h.user_id = $1`,
    [userId, id, today],
  );
  const h = rows[0];
  if (!h) return null;
  const off = await listTimeOff(userId);
  return { days: h.dates.filter((d) => d.startsWith(month)), best: bestStreak(h.dates, h.per_week, today, off, h.created), per_week: h.per_week };
}

export async function addHabit(
  userId: string,
  name: string,
  emoji: string | null,
  perWeek: number | null,
  /** The browser's: sent again after its answer was lost, it is the same habit. */
  id?: string,
): Promise<Habit | "full"> {
  const count = await pool.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM ${T.habits} WHERE user_id = $1 AND id IS DISTINCT FROM $2::uuid`,
    [userId, id ?? null],
  );
  if (count.rows[0]!.n >= MAX_HABITS) return "full";
  const { rows } = await pool.query<Habit>(
    `INSERT INTO ${T.habits} AS h (user_id, name, emoji, per_week, sort_order, id)
     VALUES ($1, $2, $3, $4, (SELECT coalesce(max(sort_order), 0) + 1 FROM ${T.habits} WHERE user_id = $1),
             COALESCE($5::uuid, gen_random_uuid()))
     ON CONFLICT (id) DO UPDATE SET id = EXCLUDED.id WHERE (h.user_id, h.name) = (EXCLUDED.user_id, EXCLUDED.name)
     RETURNING ${COLS}`,
    [userId, name, emoji, perWeek, id ?? null],
  );
  if (!rows[0]) throw new Conflict();
  return rows[0];
}

/** `emoji: null` clears it and `per_week: null` is every day; an absent field is left as it is. Null for another user's habit. */
export async function updateHabit(
  userId: string,
  id: string,
  patch: { name?: string; emoji?: string | null; per_week?: number | null },
): Promise<Habit | null> {
  const { rows } = await pool.query<Habit>(
    `UPDATE ${T.habits}
        SET name = coalesce($3, name),
            emoji = CASE WHEN $4::boolean THEN $5 ELSE emoji END,
            per_week = CASE WHEN $6::boolean THEN $7::smallint ELSE per_week END
      WHERE id = $2 AND user_id = $1
      RETURNING ${COLS}`,
    [
      userId, id, patch.name ?? null, patch.emoji !== undefined, patch.emoji ?? null,
      patch.per_week !== undefined, patch.per_week ?? null,
    ],
  );
  return rows[0] ?? null;
}

export async function deleteHabit(userId: string, id: string): Promise<boolean> {
  const { rowCount } = await pool.query(`DELETE FROM ${T.habits} WHERE id = $2 AND user_id = $1`, [userId, id]);
  return (rowCount ?? 0) > 0;
}

/** False unless `ids` is exactly the user's habits, each once. */
export async function reorderHabits(userId: string, ids: string[]): Promise<boolean> {
  return withTransaction(async (client) => {
    const { rows } = await client.query<{ id: string }>(
      `SELECT id FROM ${T.habits} WHERE user_id = $1 FOR UPDATE`,
      [userId],
    );
    const mine = new Set(rows.map((r) => r.id));
    if (ids.length !== mine.size || new Set(ids).size !== ids.length || !ids.every((id) => mine.has(id))) {
      return false;
    }
    await client.query(
      `UPDATE ${T.habits} h SET sort_order = o.n
         FROM unnest($2::uuid[]) WITH ORDINALITY AS o(id, n)
        WHERE h.id = o.id AND h.user_id = $1`,
      [userId, ids],
    );
    return true;
  });
}

/** False only when the habit isn't the caller's, so re-marking a day in the requested state is still true. */
export async function setDone(userId: string, habitId: string, date: string, done: boolean): Promise<boolean> {
  const write = done
    ? `INSERT INTO ${T.habitCompletions} (user_id, habit_id, completed_date)
       SELECT $1::uuid, id, $3::date FROM h
       ON CONFLICT (habit_id, completed_date) DO NOTHING`
    : `DELETE FROM ${T.habitCompletions} WHERE habit_id IN (SELECT id FROM h) AND completed_date = $3::date`;
  const { rows } = await pool.query<{ n: number }>(
    `WITH h AS (SELECT id FROM ${T.habits} WHERE id = $2 AND user_id = $1),
          w AS (${write})
     SELECT count(*)::int AS n FROM h`,
    [userId, habitId, date],
  );
  return rows[0]!.n > 0;
}

/** How many habits were done on each day that had any. */
export async function habitCounts(userId: string, from: string, to: string): Promise<{ date: string; done: number }[]> {
  const { rows } = await pool.query<{ date: string; done: number }>(
    `SELECT completed_date::text AS date, COUNT(*)::int AS done FROM ${T.habitCompletions}
      WHERE user_id = $1 AND completed_date BETWEEN $2 AND $3 GROUP BY completed_date ORDER BY completed_date`,
    [userId, from, to],
  );
  return rows;
}
