import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/requireAuth";
import { validate } from "../middleware/validate";
import { idParams, isoDate, isoInstant, todayQuery, uuid, within } from "../validation";
import { BARCODE, FOOD_ID_MAX, FOOD_NAME_MAX, FOOD_SEARCH_MAX, isRealDate, LIMITS, SERVING_NAME_MAX } from "@dashboard/shared";
import { listTargets, insertTarget } from "../repositories/nutritionTargets";
import { NotFound } from "../errors";
import {
  addEntry, copyDay, dayTotals, deleteEntries, deleteEntry, listDiary, listEntryCalories, listRecents, updateEntry,
} from "../repositories/foodLog";
import {
  mifflinStJeor, plausibleAdaptive, shiftISO, tdeeFromLog, TDEE_WINDOW_DAYS, wholeDays,
} from "@dashboard/shared";
import type { BodyWeightEntry, Profile, TdeeHint } from "@dashboard/shared";
import { getProfile } from "../repositories/profiles";
import { listWeights } from "../repositories/bodyWeight";
import { route } from "./route";

export const nutritionRouter = Router();

// Router level, so a route added to this file is protected by default.
nutritionRouter.use(requireAuth);

const targetBody = z.object({
  effective_from: isoDate,
  goal_mode: z.enum(["cut", "maintain", "bulk"]),
  calories: within(LIMITS.targetKcal),
  protein_g: within(LIMITS.targetProtein),
  fat_g: within(LIMITS.targetFat),
  carbs_g: within(LIMITS.targetCarbs),
});

nutritionRouter.get("/targets", route(async (req, res) => {
  res.json(await listTargets(req.userId));
}));

nutritionRouter.post("/targets", validate({ body: targetBody }), route(async (req, res) => {
  res.status(201).json(await insertTarget(req.userId, req.body as z.infer<typeof targetBody>));
}));

const amount = within(LIMITS.foodAmount);
const grams = within(LIMITS.entryGrams);
const perAmount = within(LIMITS.foodValue).nullable();
const label = within(LIMITS.labelGrams).nullable().default(null);

const foodBody = z
  .object({
    source: z.enum(["off", "cofid", "manual"]),
    external_id: z.string().min(1).max(FOOD_ID_MAX).nullable(),
    name: z.string().trim().min(1).max(FOOD_NAME_MAX),
    brand: z.string().trim().max(FOOD_NAME_MAX).nullable(),
    barcode: z.string().regex(BARCODE, "A barcode is 8 to 14 digits").nullable().optional(),
    serving_description: z.string().trim().max(SERVING_NAME_MAX).nullable(),
    serving_grams: within(LIMITS.servingGrams).nullable(),
    kcal_per_serving: perAmount,
    protein_per_serving: perAmount,
    fat_per_serving: perAmount,
    carbs_per_serving: perAmount,
    kcal_per_100g: perAmount,
    protein_per_100g: perAmount,
    fat_per_100g: perAmount,
    carbs_per_100g: perAmount,
    fibre_per_100g: perAmount,
    sugar_per_100g: perAmount,
    sat_fat_per_100g: perAmount,
    salt_per_100g: perAmount,
    fibre_per_serving: perAmount,
    sugar_per_serving: perAmount,
    sat_fat_per_serving: perAmount,
    salt_per_serving: perAmount,
  })
  .refine((f) => (f.source === "manual") === (f.external_id === null), {
    message: "external_id is required for search foods and must be empty for manual ones",
  });

const entryBody = z
  .object({
    date: isoDate,
    name: z.string().trim().min(1).max(FOOD_NAME_MAX),
    quantity: amount,
    unit: z.enum(["serving", "g"]),
    calories: within(LIMITS.entryKcal),
    protein_g: grams,
    fat_g: grams,
    carbs_g: grams,
    fibre_g: label,
    sugar_g: label,
    sat_fat_g: label,
    salt_g: label,
    food_item_id: uuid.optional(),
    food: foodBody.optional(),
    // When it was eaten: a past day's food, or one that Undo puts back. Now, if absent.
    logged_at: isoInstant.optional(),
    // The one it had, from Undo: a restore knows an entry by nothing else. Else a new one, so a retry adds nothing twice.
    id: uuid.optional(),
  })
  .refine((b) => !(b.food_item_id && b.food), { message: "Send food_item_id or food, not both" });

const entryPatch = z
  .object({ quantity: amount.optional(), logged_at: isoInstant.optional() })
  .refine((b) => b.quantity !== undefined || b.logged_at !== undefined, { message: "Send an amount or a time" });

const copyBody = z
  // `ids` copies part of the day, one meal; absent, all of it. Never empty, which would read as either.
  .object({ from: isoDate, to: isoDate, ids: z.array(uuid).min(1).max(500).optional(), id: uuid.optional() })
  .refine((b) => b.from !== b.to, { message: "Pick a different day to copy from" });

const dateQuery = z.object({ date: isoDate });

nutritionRouter.get("/diary", validate({ query: dateQuery }), route(async (req, res) => {
  res.json(await listDiary(req.userId, (req.query as z.infer<typeof dateQuery>).date));
}));

// Food's 7-day strip, bounded; refines check each date first, as shiftISO throws on a malformed one (500 not 400).
const daysQuery = z
  .object({ from: isoDate, to: isoDate })
  .refine((q) => !isRealDate(q.from) || !isRealDate(q.to) || q.from <= q.to, { message: "from must not be after to" })
  .refine((q) => !isRealDate(q.from) || !isRealDate(q.to) || q.to <= shiftISO(q.from, 30), { message: "At most 31 days" });

nutritionRouter.get("/days", validate({ query: daysQuery }), route(async (req, res) => {
  const { from, to } = req.query as z.infer<typeof daysQuery>;
  res.json(await dayTotals(req.userId, from, to));
}));

nutritionRouter.post("/diary", validate({ body: entryBody }), route(async (req, res) => {
  const entry = await addEntry(req.userId, req.body as z.infer<typeof entryBody>);
  // Not the caller's food. 404, not 403 - see weight.ts.
  if (!entry) throw new NotFound("Food not found");
  res.status(201).json(entry);
}));

nutritionRouter.post("/diary/copy", validate({ body: copyBody }), route(async (req, res) => {
  const { from, to, ids, id } = req.body as z.infer<typeof copyBody>;
  res.status(201).json(await copyDay(req.userId, from, to, ids, id));
}));

const undoCopyBody = z.object({ ids: z.array(uuid).min(1).max(500) });

nutritionRouter.post("/diary/undo-copy", validate({ body: undoCopyBody }), route(async (req, res) => {
  const { ids } = req.body as z.infer<typeof undoCopyBody>;
  if ((await deleteEntries(req.userId, ids)) === 0) throw new NotFound("Entries not found");
  res.sendStatus(204);
}));

nutritionRouter.patch(
  "/diary/:id",
  validate({ params: idParams, body: entryPatch }),
  route(async (req, res) => {
    const entry = await updateEntry(req.userId, req.params.id!, req.body as z.infer<typeof entryPatch>);
    if (!entry) throw new NotFound("Entry not found");
    res.json(entry);
  }),
);

nutritionRouter.delete("/diary/:id", validate({ params: idParams }), route(async (req, res) => {
  if (!(await deleteEntry(req.userId, req.params.id!))) throw new NotFound("Entry not found");
  res.sendStatus(204);
}));

// With `q`, the few that match it, for the top of a search.
const recentsQuery = z.object({ q: z.string().trim().min(2).max(FOOD_SEARCH_MAX).optional() });

nutritionRouter.get("/recents", validate({ query: recentsQuery }), route(async (req, res) => {
  const { q } = req.query as z.infer<typeof recentsQuery>;
  res.json(await (q ? listRecents(req.userId, 5, q) : listRecents(req.userId)));
}));

/** The formula hint, or null until all four body details and a weigh-in exist. */
function formulaHint(profile: Profile | null, latest: BodyWeightEntry | null, today: string): TdeeHint["formula"] {
  if (!profile || !latest) return null;
  const { height_cm, birth_year, sex, activity_level } = profile;
  if (height_cm === null || birth_year === null || sex === null || activity_level === null) return null;
  // A hint, so the year is precise enough: nobody's maintenance moves on their birthday.
  const age = Number(today.slice(0, 4)) - birth_year;
  return {
    kcal: mifflinStJeor({ weightKg: latest.weight_kg, heightCm: height_cm, age, sex, activity: activity_level }),
    weight_kg: latest.weight_kg,
    age,
  };
}

nutritionRouter.get("/tdee", validate({ query: todayQuery }), route(async (req, res) => {
  const { today } = req.query as z.infer<typeof todayQuery>;
  // The 28 days ending YESTERDAY: today is still being eaten.
  const windowStart = shiftISO(today, -TDEE_WINDOW_DAYS);
  const windowEnd = shiftISO(today, -1);
  const [profile, weightsNewestFirst, entries] = await Promise.all([
    getProfile(req.userId),
    listWeights(req.userId),
    listEntryCalories(req.userId, windowStart, windowEnd),
  ]);
  const latest = weightsNewestFirst.find((w) => w.date <= today) ?? null;
  const adaptive = tdeeFromLog({ entries, weights: [...weightsNewestFirst].reverse(), windowStart, windowEnd });
  const formula = formulaHint(profile, latest, today);
  const { kcal: whole, short } = wholeDays(entries);
  const body: TdeeHint = {
    formula,
    adaptive:
      adaptive && plausibleAdaptive(adaptive.kcal, formula?.kcal ?? null)
        ? { kcal: adaptive.kcal, days_logged: adaptive.daysLogged, weigh_ins: adaptive.weighIns }
        : null,
    days_logged: whole.length,
    short_days: short,
  };
  res.json(body);
}));
