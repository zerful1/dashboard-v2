/** What a number may be. The server refuses the rest, and the box says so before anything is sent. */
export interface Limit {
  min: number;
  max: number;
  /** Above the minimum, not on it: nobody weighs 0. */
  over?: true;
  whole?: true;
}

export const LIMITS = {
  bodyKg: { min: 0, over: true, max: 500 },
  goalKg: { min: 0, over: true, max: 500 },
  setKg: { min: 0, max: 500 },
  reps: { min: 1, max: 200, whole: true },
  cardioMinutes: { min: 0, max: 1000 },
  cardioKcal: { min: 0, max: 10_000 },
  cardioOther: { min: 0, max: 1000 },
  targetKcal: { min: 0, over: true, max: 10_000, whole: true },
  targetProtein: { min: 0, max: 1000, whole: true },
  targetFat: { min: 0, max: 1000, whole: true },
  targetCarbs: { min: 0, max: 1500, whole: true },
  foodAmount: { min: 0, over: true, max: 100_000 },
  servingGrams: { min: 0, over: true, max: 5000 },
  foodValue: { min: 0, max: 20_000 },
  entryKcal: { min: 0, max: 20_000 },
  entryGrams: { min: 0, max: 5000 },
  labelGrams: { min: 0, max: 1000 },
  heightCm: { min: 100, max: 250 },
  birthYear: { min: 1900, max: 2100, whole: true },
} as const satisfies Record<string, Limit>;

/** A food's barcode. */
export const BARCODE = /^\d{8,14}$/;
/** Another database's own number for a food. */
export const FOOD_ID_MAX = 100;

/** Sets of one exercise in a session. */
export const MAX_SETS = 20;
/** Exercises on one day, and so the most last times asked for at once. */
export const MAX_DAY_EXERCISES = 200;

// How long a name or a note may be: its box stops there (`maxLength`), and the server refuses more.
export const EXERCISE_NAME_MAX = 80;
export const CARDIO_NAME_MAX = 60;
export const SPLIT_LABEL_MAX = 30;
/** Days in a split: two weeks of them. */
export const SPLIT_DAYS_MAX = 14;
/** Two lines on a phone. */
export const MACHINE_NOTE_MAX = 120;
export const WEIGH_IN_NOTE_MAX = 500;
export const HABIT_NAME_MAX = 40;
export const HABIT_EMOJI_MAX = 16;
export const TIME_OFF_REASON_MAX = 24;
/** A food's name, or its brand's. */
export const FOOD_NAME_MAX = 200;
export const SERVING_NAME_MAX = 100;
export const FOOD_SEARCH_MAX = 100;
