// Identity

export type Sex = "male" | "female";
export type ActivityLevel = "sedentary" | "light" | "moderate" | "very" | "extra";

export interface Profile {
  user_id: string;
  timezone: string;
  updated_at: string;
  // Optional body details, used only by the nutrition TDEE hint.
  height_cm: number | null;
  birth_year: number | null;
  sex: Sex | null;
  activity_level: ActivityLevel | null;
  /** The body the muscle map draws; null is the default, male. */
  map_body: Sex | null;
}

// Body weight

export interface BodyWeightEntry {
  id: string;
  user_id: string;
  date: string; // ISO date: 'YYYY-MM-DD'
  weight_kg: number;
  notes: string | null;
  created_at: string;
}

// Training

export interface Exercise {
  id: string;
  user_id: string;
  day_type: number;
  exercise_name: string;
  sort_order: number;
}

export interface WorkoutSession {
  id: string;
  user_id: string;
  date: string;
  day_type: number;
  day_name: string; // snapshotted at log time; old sessions keep their original split's name
  notes: string | null;
  created_at: string;
}

/** A session as the history list shows it. */
export interface SessionSummary extends WorkoutSession {
  /** Distinct exercises with sets. */
  lifts: number;
  /** Sets logged. A cardio-only session has 0 and 0. */
  sets: number;
  /** Weight x reps over its weighted sets, as the weekly review counts volume. */
  volume_kg: number;
}

/** A target the Insights page projects toward (006_goals). */
export interface Goal {
  id: string;
  user_id: string;
  kind: "weight" | "lift";
  /** Null for the weight goal. */
  exercise_name: string | null;
  target_kg: number;
  /** When the goal was set: the week's average weight, or the lift's heaviest set of its last 12 weeks (of all time, with none in those). */
  start_kg: number | null;
  created_at: string;
}

export interface WorkoutSet {
  id: string;
  user_id: string;
  session_id: string;
  exercise_name: string;
  set_number: number;
  /** On a bodyweight set, the added weight: 0 is plain bodyweight. */
  weight_kg: number;
  /** The reps that count: on a single-sided set, the lower side (004_unilateral_sets). */
  reps: number;
  /** Both or neither, and only on a single-sided set. */
  reps_left: number | null;
  reps_right: number | null;
  is_bodyweight: boolean;
}

/** The last time one exercise was done: that session's date, and its sets of it. */
export interface LastTime {
  date: string;
  sets: WorkoutSet[];
}

/** One cardio entry within a session. */
export interface CardioEntry {
  id: string;
  user_id: string;
  session_id: string;
  exercise: string;
  distance_miles: number | null;
  duration_minutes: number | null;
  speed: number | null;
  incline: number | null;
  calories_burned: number | null;
  /** When it was logged, for Undo; null on old entries. */
  created_at: string | null;
}

export interface SessionContents {
  /** By exercise, then set number. */
  sets: WorkoutSet[];
  cardio: CardioEntry[];
}

/** A day's session with all that is in it: one answer for Gym and Home to wait for. */
export interface LoggedSession extends WorkoutSession, SessionContents {}

// Habits

export interface Habit {
  id: string;
  user_id: string;
  name: string;
  emoji: string | null;
  /** Days a week it is meant for, 1 to 6; null is every day (010_habit_per_week). */
  per_week: number | null;
  sort_order: number;
  created_at: string;
}

/** GET /api/year: what each day since `from` holds, for the map diary. Days with nothing are absent. */
export interface YearDays {
  sessions: SessionSummary[];
  food: { date: string; calories: number }[];
  habits: { date: string; done: number }[];
}

/** How a machine is set up, by exercise name, so it holds on every day. */
export interface ExerciseNote {
  exercise_name: string;
  note: string;
}

/** Days away or ill, both ends included (011_time_off). */
export interface TimeOff {
  id: string;
  user_id: string;
  start_date: string;
  end_date: string;
  reason: string | null;
  created_at: string;
}

/** GET /api/habits: a habit with what the screens show of it. */
export interface HabitSummary extends Habit {
  /** The user's own day it was added; `created_at` is in UTC. */
  created: string;
  /** Consecutive days, or weeks for a habit with a `per_week`, up to now (habitStreak). */
  streak: number;
  /** Days done within the 7 days ending today, ascending. */
  recent: string[];
}

/** GET /api/habits/:id/days: one habit's month. */
export interface HabitMonth {
  /** Days done in the month, ascending; none after the caller's today. */
  days: string[];
  /** The longest streak ever, in the same unit as `streak`. */
  best: number;
  /** What `best` was counted by, since a cached month can outlive an edit; null is days. */
  per_week: number | null;
}

// Nutrition

export type GoalMode = "cut" | "maintain" | "bulk";

export interface NutritionTarget {
  id: string;
  user_id: string;
  effective_from: string; // 'YYYY-MM-DD'
  goal_mode: GoalMode;
  calories: number;
  protein_g: number;
  fat_g: number;
  carbs_g: number;
  created_at: string;
}

/** All sources follow UK convention: carbs exclude fibre. */
export type FoodExternalSource = "off" | "cofid" | "manual";

/** Label grams on the search wire format; absent and null both mean UNKNOWN, never zero. */
export interface LabelValues {
  fibre?: number | null;
  sugar?: number | null;
  satFat?: number | null;
  salt?: number | null;
}

/** Label-nutrient grams snapshotted onto a diary entry. NULL = unknown, never zero. */
export interface LabelTotals {
  fibre_g: number | null;
  sugar_g: number | null;
  sat_fat_g: number | null;
  salt_g: number | null;
}

export interface FoodItem {
  id: string;
  user_id: string;
  name: string;
  brand: string | null;
  serving_description: string | null;
  serving_grams: number | null;
  kcal_per_serving: number | null;
  protein_per_serving: number | null;
  fat_per_serving: number | null;
  carbs_per_serving: number | null;
  kcal_per_100g: number | null;
  protein_per_100g: number | null;
  fat_per_100g: number | null;
  carbs_per_100g: number | null;
  fibre_per_100g: number | null;
  sugar_per_100g: number | null;
  sat_fat_per_100g: number | null;
  salt_per_100g: number | null;
  fibre_per_serving: number | null;
  sugar_per_serving: number | null;
  sat_fat_per_serving: number | null;
  salt_per_serving: number | null;
  external_source: FoodExternalSource;
  external_id: string | null;
  barcode: string | null;
  created_at: string;
}

export type FoodLogUnit = "serving" | "g";

/** Name and macros are snapshotted at write time, so editing a food never rewrites history. */
export interface FoodLogEntry extends LabelTotals {
  id: string;
  user_id: string;
  date: string; // 'YYYY-MM-DD'
  logged_at: string; // ISO timestamp
  food_item_id: string | null;
  name: string;
  quantity: number;
  unit: FoodLogUnit;
  calories: number;
  protein_g: number;
  fat_g: number;
  carbs_g: number;
}

/** A serving option on a food-search hit; the short macro keys (p/f/c) are the search wire format. */
export interface FoodHitServing extends LabelValues {
  label: string;
  grams: number;
  kcal: number;
  p: number;
  f: number;
  c: number;
}

/** `source` is narrower than FoodExternalSource — search only ever yields these two. */
export interface FoodHit {
  source: "off" | "cofid";
  externalId: string;
  name: string;
  brand?: string;
  /** Set by a barcode lookup, and on a search hit listed without nutrients. */
  barcode?: string;
  /** Empty for a branded search hit listed without nutrients: the client reads it by `barcode` when picked. */
  servings: FoodHitServing[];
  per100g: ({ kcal: number; p: number; f: number; c: number } & LabelValues) | null;
}

export interface FoodSearchResult {
  hits: FoodHit[];
  warnings?: string[];
}

/** GET /api/food/barcode/:code: a library food comes back as the item, so logging links to its row. */
export type BarcodeResult = { source: "library"; item: FoodItem } | { source: "off"; hit: FoodHit };

/** The nutrition a food carries, per serving and per 100 g. */
export type FoodNutrition = Pick<
  FoodItem,
  | "serving_description" | "serving_grams"
  | "kcal_per_serving" | "protein_per_serving" | "fat_per_serving" | "carbs_per_serving"
  | "kcal_per_100g" | "protein_per_100g" | "fat_per_100g" | "carbs_per_100g"
  | "fibre_per_100g" | "sugar_per_100g" | "sat_fat_per_100g" | "salt_per_100g"
  | "fibre_per_serving" | "sugar_per_serving" | "sat_fat_per_serving" | "salt_per_serving"
>;

/** A food to store in the user's library as an entry is logged. */
export interface FoodInput extends FoodNutrition {
  source: FoodExternalSource;
  /** The search source's own id. Null exactly when source is 'manual'. */
  external_id: string | null;
  name: string;
  brand: string | null;
  /** The packet's barcode, when it was scanned or typed; never cleared once stored. */
  barcode?: string | null;
}

/** POST /api/nutrition/diary. Send at most one of food_item_id and food. */
export interface DiaryEntryInput extends LabelTotals {
  date: string; // 'YYYY-MM-DD', the day chosen on the client
  name: string;
  quantity: number;
  unit: FoodLogUnit;
  calories: number;
  protein_g: number;
  fat_g: number;
  carbs_g: number;
  /** When it was eaten: a past day's food, or one that Undo puts back. Otherwise the server says now. */
  logged_at?: string;
  /** From Undo, the id it had, so restoring an older download doesn't add it again. From the rest, a new one: sent twice, it is kept once. */
  id?: string;
  /** Link to a food already in the caller's library... */
  food_item_id?: string;
  /** ...or store this one there first. */
  food?: FoodInput;
}

/** PATCH /api/nutrition/diary/:id. At least one; a new time alone leaves the nutrients as they are. */
export interface DiaryEntryPatch {
  quantity?: number;
  logged_at?: string;
}

export type TargetInput = Pick<
  NutritionTarget,
  "effective_from" | "goal_mode" | "calories" | "protein_g" | "fat_g" | "carbs_g"
>;

export interface RecentFood {
  /** The most recent entry for this food; its amount is the default next time. */
  entry: FoodLogEntry;
  /** The library item, when the entry was linked to one. */
  item: FoodItem | null;
}

export interface TdeeHint {
  formula: { kcal: number; weight_kg: number; age: number } | null;
  adaptive: { kcal: number; days_logged: number; weigh_ins: number } | null;
  /** Whole days of food in the 28-day window, for "N of 14" while adaptive is null. */
  days_logged: number;
  /** Days in it with too little logged to be a whole one, left out of both. */
  short_days: number;
}

/** GET /api/nutrition/days: one day's totals, for a day with entries. */
export interface DayTotal {
  date: string; // 'YYYY-MM-DD'
  calories: number;
  protein_g: number;
}

// Export

/** GET /api/export: rows are deliberately untyped, mirroring the database; `version` names the shape. */
export interface ExportFile {
  format: "dashboard-export";
  version: 1;
  exported_at: string;
  account: { id: string; email: string; created_at: string };
  /** Keyed by database table name; every value is an array, even for one-row tables. */
  tables: Record<string, Record<string, unknown>[]>;
}

/** What Settings says is stored, beside the download. */
export interface DataSummary {
  /** The earliest date among weigh-ins, sessions and food entries; null when there is none. */
  since: string | null;
  weighIns: number;
  sessions: number;
  /** Distinct dates with a food entry. */
  foodDays: number;
  habits: number;
}
