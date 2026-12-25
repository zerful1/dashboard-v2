import { z } from "zod";
import { EXERCISE_NAME_MAX, isRealDate, type Limit } from "@dashboard/shared";

/** A YYYY-MM-DD that exists: "2026-02-31" must not reach Postgres, where it is a 500. */
export const isoDate = z.string().refine(isRealDate, "Expected a date as YYYY-MM-DD");

/** A number inside one of shared's LIMITS, which the forms show beside the box. */
export function within({ min, max, over, whole }: Limit) {
  const n = over ? z.number().gt(min).max(max) : z.number().min(min).max(max);
  return whole ? n.int() : n;
}

export const exerciseName = z.string().trim().min(1).max(EXERCISE_NAME_MAX);

/** An instant as the API sends one, for putting a deleted row back with its own time. */
export const isoInstant = z.string().datetime({ offset: true });

/** A deleted entry's session as the client last saw it (repositories/sessions.ts, putBackSession). */
export const sessionSnapshot = z.object({
  date: isoDate,
  day_type: z.number().int().positive(),
  day_name: z.string().min(1).max(200),
  created_at: isoInstant,
});

/** An IANA zone or UTC, by name only: Postgres reads a bare "+01:00" with the sign reversed. */
export function isTimeZone(zone: string): boolean {
  if (zone !== "UTC" && !/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)+$/.test(zone)) return false;
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}
