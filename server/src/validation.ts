import { z } from "zod";
import { EXERCISE_NAME_MAX, isRealDate, LIMITS, SPLIT_DAYS_MAX, SPLIT_LABEL_MAX, type Limit } from "@dashboard/shared";

/** A YYYY-MM-DD that exists: "2026-02-31" must not reach Postgres, where it is a 500. */
export const isoDate = z.string().refine(isRealDate, "Expected a date as YYYY-MM-DD");

/** The caller's own date: a deployed server is UTC, so it can't know what day it is for them. */
export const todayQuery = z.object({ today: isoDate });

export const uuid = z.string().uuid();
export const idParams = z.object({ id: uuid });
export const sessionIdQuery = z.object({ session_id: uuid });

/** A number inside one of shared's LIMITS, which the forms show beside the box. */
export function within({ min, max, over, whole }: Limit) {
  const n = over ? z.number().gt(min).max(max) : z.number().min(min).max(max);
  return whole ? n.int() : n;
}

export const exerciseName = z.string().trim().min(1).max(EXERCISE_NAME_MAX);

/** What the calorie estimate works from: each may be missing, and null clears it. The DB CHECKs repeat these bounds. */
export const bodyDetails = z.object({
  height_cm: within(LIMITS.heightCm).nullish(),
  birth_year: within(LIMITS.birthYear).nullish(),
  sex: z.enum(["male", "female"]).nullish(),
  activity_level: z.enum(["sedentary", "light", "moderate", "very", "extra"]).nullish(),
});

const dayType = z.number().int().positive();

export const splitConfig = z
  .object({
    days: z.array(z.object({ day_type: dayType, label: z.string().trim().min(1).max(SPLIT_LABEL_MAX) })).min(1).max(SPLIT_DAYS_MAX),
    // Exactly seven, Monday-first: a shorter array makes getTodayDayType return 'rest' silently.
    week: z.array(z.union([dayType, z.literal("rest")])).length(7),
  })
  .refine((c) => c.week.every((slot) => slot === "rest" || c.days.some((d) => d.day_type === slot)), {
    message: "Every week slot must be 'rest' or an existing day_type",
  });

/** An instant as the API sends one, for putting a deleted row back with its own time. */
export const isoInstant = z.string().datetime({ offset: true });

/** A deleted entry's session as the client last saw it (repositories/sessions.ts, putBackSession). */
export const sessionSnapshot = z.object({
  date: isoDate,
  day_type: dayType,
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
