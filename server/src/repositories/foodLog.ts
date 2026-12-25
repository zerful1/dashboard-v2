import { pool, withTransaction } from "../db/pool";
import { T } from "../config";
import { dedupRecents } from "@dashboard/shared";
import type { DayTotal, DiaryEntryInput, DiaryEntryPatch, FoodLogEntry, RecentFood } from "@dashboard/shared";
import { listFoodItemsByIds, ownsFoodItem, upsertFoodItem } from "./foodItems";

const NUMERIC = ["quantity", "calories", "protein_g", "fat_g", "carbs_g", "fibre_g", "sugar_g", "sat_fat_g", "salt_g"] as const;
const SNAPSHOT = ["calories", "protein_g", "fat_g", "carbs_g", "fibre_g", "sugar_g", "sat_fat_g", "salt_g"] as const;

// date::text for the BST reason in bodyWeight.ts. logged_at is an instant
// (timestamptz), so it is safe as a Date and serialises to ISO.
export const ENTRY_COLS = [
  "id", "user_id", "date::text AS date", "logged_at", "food_item_id", "name", "unit",
  ...NUMERIC.map((c) => `${c}::float8 AS ${c}`),
].join(", ");

export async function listDiary(userId: string, date: string): Promise<FoodLogEntry[]> {
  const { rows } = await pool.query<FoodLogEntry>(
    `SELECT ${ENTRY_COLS} FROM ${T.foodLogEntries}
      WHERE user_id = $1 AND date = $2
      ORDER BY logged_at, id`,
    [userId, date],
  );
  return rows;
}

/** Logs one entry in one transaction, so a failed insert leaves no orphan food; null if `food_item_id` isn't theirs. */
export async function addEntry(userId: string, input: DiaryEntryInput): Promise<FoodLogEntry | null> {
  return withTransaction(async (client) => {
    let foodItemId: string | null = null;
    if (input.food) {
      foodItemId = await upsertFoodItem(client, userId, input.food);
    } else if (input.food_item_id) {
      if (!(await ownsFoodItem(client, userId, input.food_item_id))) return null;
      foodItemId = input.food_item_id;
    }
    const { rows } = await client.query<FoodLogEntry>(
      `INSERT INTO ${T.foodLogEntries}
         (user_id, date, food_item_id, name, quantity, unit, calories, protein_g, fat_g, carbs_g,
          fibre_g, sugar_g, sat_fat_g, salt_g, logged_at, id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, COALESCE($15::timestamptz, now()),
               COALESCE($16::uuid, gen_random_uuid()))
       RETURNING ${ENTRY_COLS}`,
      [
        userId, input.date, foodItemId, input.name, input.quantity, input.unit,
        input.calories, input.protein_g, input.fat_g, input.carbs_g,
        input.fibre_g ?? null, input.sugar_g ?? null, input.sat_fat_g ?? null, input.salt_g ?? null,
        input.logged_at ?? null, input.id ?? null,
      ],
    );
    return rows[0]!;
  });
}

/** A new amount scales every nutrient by new/old in SQL (SET reads OLD values; NULL stays NULL); a new time alone doesn't. */
export async function updateEntry(userId: string, id: string, patch: DiaryEntryPatch): Promise<FoodLogEntry | null> {
  const params: unknown[] = [userId, id];
  const sets: string[] = [];
  if (patch.quantity !== undefined) {
    const p = `$${params.push(patch.quantity)}`;
    sets.push(...SNAPSHOT.map((c) => `${c} = ${c} * ${p} / quantity`), `quantity = ${p}`);
  }
  if (patch.logged_at !== undefined) sets.push(`logged_at = $${params.push(patch.logged_at)}::timestamptz`);
  if (sets.length === 0) throw new Error("updateEntry needs an amount or a time");
  const { rows } = await pool.query<FoodLogEntry>(
    `UPDATE ${T.foodLogEntries}
        SET ${sets.join(", ")}
      WHERE user_id = $1 AND id = $2
      RETURNING ${ENTRY_COLS}`,
    params,
  );
  return rows[0] ?? null;
}

/** Scoped, so a foreign id deletes nothing and reports false - see weight.ts on 404 vs 403. */
export async function deleteEntry(userId: string, id: string): Promise<boolean> {
  const res = await pool.query(`DELETE FROM ${T.foodLogEntries} WHERE user_id = $1 AND id = $2`, [userId, id]);
  return (res.rowCount ?? 0) > 0;
}

/** Copies `from`'s entries (only `ids`, when given) to `to`, shifting logged_at by whole local days to keep times and order. */
export async function copyDay(userId: string, from: string, to: string, ids?: string[]): Promise<FoodLogEntry[]> {
  const { rows } = await pool.query<FoodLogEntry>(
    `WITH tz AS (SELECT timezone AS z FROM ${T.profiles} WHERE user_id = $1),
     ins AS (
       INSERT INTO ${T.foodLogEntries}
         (user_id, date, logged_at, food_item_id, name, quantity, unit, calories, protein_g, fat_g, carbs_g,
          fibre_g, sugar_g, sat_fat_g, salt_g)
       SELECT user_id, $3::date,
              -- Whole local days in the user's timezone, so 08:00 stays 08:00
              -- across a clock change.
              ((logged_at AT TIME ZONE tz.z) + ($3::date - $2::date) * interval '1 day') AT TIME ZONE tz.z,
              food_item_id, name, quantity, unit, calories, protein_g, fat_g, carbs_g,
              fibre_g, sugar_g, sat_fat_g, salt_g
         FROM ${T.foodLogEntries}, tz
        WHERE user_id = $1 AND date = $2::date
          AND ($4::uuid[] IS NULL OR id = ANY($4::uuid[]))
       RETURNING *
     )
     SELECT ${ENTRY_COLS} FROM ins ORDER BY logged_at, id`,
    [userId, from, to, ids ?? null],
  );
  return rows;
}

/** Distinct recent foods with their latest entry; two scoped queries, not a join, so items are the user's. */
export async function listRecents(userId: string, limit = 30): Promise<RecentFood[]> {
  const { rows } = await pool.query<FoodLogEntry>(
    `SELECT ${ENTRY_COLS} FROM ${T.foodLogEntries}
      WHERE user_id = $1
      ORDER BY logged_at DESC, id DESC
      LIMIT 200`,
    [userId],
  );
  const recents = dedupRecents(rows, limit);
  const ids = [...new Set(recents.map((e) => e.food_item_id).filter((v): v is string => v !== null))];
  const items = ids.length > 0 ? await listFoodItemsByIds(userId, ids) : [];
  const byId = new Map(items.map((i) => [i.id, i]));
  return recents.map((entry) => ({
    entry,
    item: entry.food_item_id ? (byId.get(entry.food_item_id) ?? null) : null,
  }));
}

/** Calories per entry between two dates inclusive: the TDEE hint's intake. */
export async function listEntryCalories(
  userId: string,
  from: string,
  to: string,
): Promise<{ date: string; calories: number }[]> {
  const { rows } = await pool.query<{ date: string; calories: number }>(
    `SELECT date::text AS date, calories::float8 AS calories
       FROM ${T.foodLogEntries}
      WHERE user_id = $1 AND date BETWEEN $2 AND $3`,
    [userId, from, to],
  );
  return rows;
}

/** Each day's kcal and protein between two dates inclusive, days with entries only. Rounded entry by entry, as rowSum does in shared. */
export async function dayTotals(userId: string, from: string, to: string): Promise<DayTotal[]> {
  const { rows } = await pool.query<DayTotal>(
    `SELECT date::text AS date, sum(round(calories))::float8 AS calories, sum(round(protein_g))::float8 AS protein_g
       FROM ${T.foodLogEntries}
      WHERE user_id = $1 AND date BETWEEN $2 AND $3
      GROUP BY date
      ORDER BY date`,
    [userId, from, to],
  );
  return rows;
}
