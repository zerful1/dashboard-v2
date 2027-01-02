import { pool } from "../db/pool";
import { T } from "../config";
import type { FoodHit } from "@dashboard/shared";
import { wordStarts } from "./sql";

/* The one repository with no userId: cofid_foods is global reference data with no user_id column. */

interface Row {
  food_code: string;
  name: string;
  kcal: number;
  p: number;
  f: number;
  c: number;
  fibre: number | null;
  sugar: number | null;
  satFat: number | null;
  salt: number | null;
}

/** Foods with every word typed in their name, those that start with the first one ranked first. */
export async function searchCofid(q: string, limit = 20): Promise<FoodHit[]> {
  const words = wordStarts(q);
  if (words.length === 0) return [];

  const where = words.map((_, i) => `name ~* $${i + 1}`).join(" AND ");
  const params = [...words, `^${words[0]}`, limit];
  const rank = `$${words.length + 1}`;
  const lim = `$${words.length + 2}`;

  const { rows } = await pool.query<Row>(
    `SELECT food_code, name,
            kcal_per_100g::float8 AS kcal,
            COALESCE(protein_per_100g, 0)::float8 AS p,
            COALESCE(fat_per_100g, 0)::float8 AS f,
            COALESCE(carbs_per_100g, 0)::float8 AS c,
            fibre_per_100g::float8 AS fibre,
            sugar_per_100g::float8 AS sugar,
            sat_fat_per_100g::float8 AS "satFat",
            salt_per_100g::float8 AS salt
       FROM ${T.cofidFoods}
      WHERE kcal_per_100g IS NOT NULL AND ${where}
      ORDER BY (name ~* ${rank}) DESC, length(name), name
      LIMIT ${lim}`,
    params,
  );

  return rows.map((r) => {
    const per100g = { kcal: r.kcal, p: r.p, f: r.f, c: r.c, fibre: r.fibre, sugar: r.sugar, satFat: r.satFat, salt: r.salt };
    return {
      source: "cofid" as const,
      externalId: r.food_code,
      name: r.name,
      servings: [{ label: "100 g", grams: 100, ...per100g }],
      per100g,
    };
  });
}
