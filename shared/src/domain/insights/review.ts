import type { NutritionTarget } from '../../types'
import { shiftISO } from '../date'
import { round1, windowMean } from '../weight'
import { latestActiveTarget } from '../nutrition/queries'
import type { SplitConfig } from '../splitRotation'
import { emptyDaysOff, plannedDays, type OffSpan } from '../timeOff'

/** The rows a review reads, for a span covering the week and the one before it. */
export interface ReviewInputs {
  sessionDates: string[]
  sets: { date: string; weight_kg: number; reps: number; is_bodyweight: boolean }[]
  food: { date: string; calories: number; protein_g: number }[]
  weights: { date: string; weight_kg: number }[]
  /** In the user's order. `created` is the local day each was added. */
  habits: { id: string; name: string; emoji: string | null; per_week: number | null; created: string }[]
  habitDays: { habit_id: string; date: string }[]
  timeOff: OffSpan[]
}

/** One habit's week: days done, of the days it asks for. */
export interface ReviewHabit {
  id: string
  name: string
  emoji: string | null
  done: number
  target: number
}

export interface WeekNumbers {
  training: { days: number; sets: number; volume: number }
  food: { daysLogged: number; avgKcal: number | null; avgProteinG: number | null }
  weight: { average: number | null; weighIns: number }
}

/** One day of the reviewed week. */
export interface ReviewDay {
  date: string
  /** A session that day: the rule `training.days` counts. */
  trained: boolean
  /** The day's summed calories; null when nothing was logged, never 0. */
  kcal: number | null
  /** The day's weigh-in; null when none. */
  weightKg: number | null
}

export interface WeeklyReview {
  /** The week's Monday. */
  week: string
  current: WeekNumbers
  previous: WeekNumbers
  /** Monday to Sunday of `week`: the strips beside each row. */
  days: ReviewDay[]
  /** Habits kept that week; empty when there were none. */
  habits: ReviewHabit[]
  /** Non-rest slots in the split, less days off not trained on. */
  trainingTarget: number
  /** In force on the week's Sunday; null when there was none. */
  foodTarget: { calories: number; proteinG: number } | null
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)

/** One Monday-to-Sunday week out of rows that may span more. */
export function weekNumbers(inputs: ReviewInputs, monday: string): WeekNumbers {
  const sunday = shiftISO(monday, 6)
  const inside = (date: string) => date >= monday && date <= sunday
  const sets = inputs.sets.filter((s) => inside(s.date))
  const food = inputs.food.filter((f) => inside(f.date))
  const weights = inputs.weights.filter((w) => inside(w.date))
  // As the Weight page's week rows: summed in date order, then to one decimal, so the two agree.
  const points = weights.map((w) => ({ date: w.date, kg: w.weight_kg })).sort((a, b) => a.date.localeCompare(b.date))
  const mean = windowMean(points, monday, sunday)
  const foodDays = new Set(food.map((f) => f.date)).size
  return {
    training: {
      days: new Set(inputs.sessionDates.filter(inside)).size,
      sets: sets.length,
      // A bodyweight set has no volume, whatever was added to it (its weight_kg is the added weight alone); on a single-sided set `reps` is the weaker side.
      volume: sum(sets.filter((s) => !s.is_bodyweight).map((s) => s.weight_kg * s.reps)),
    },
    food: {
      daysLogged: foodDays,
      // Over the days logged; null, not 0, when none: an empty week is 'nothing logged', not 'ate nothing'.
      avgKcal: foodDays ? sum(food.map((f) => f.calories)) / foodDays : null,
      avgProteinG: foodDays ? sum(food.map((f) => f.protein_g)) / foodDays : null,
    },
    weight: {
      average: mean === null ? null : round1(mean),
      weighIns: weights.length,
    },
  }
}

/** The seven days from `monday`, out of rows that may span more. */
export function reviewDays(inputs: ReviewInputs, monday: string): ReviewDay[] {
  return Array.from({ length: 7 }, (_, i) => {
    const date = shiftISO(monday, i)
    const food = inputs.food.filter((f) => f.date === date)
    const weight = inputs.weights.find((w) => w.date === date)
    return {
      date,
      trained: inputs.sessionDates.includes(date),
      kcal: food.length ? sum(food.map((f) => f.calories)) : null,
      weightKg: weight ? weight.weight_kg : null,
    }
  })
}

/** Each habit's days in the week from `monday`. One not yet added by then, or a week wholly off, isn't a miss: only ticks put it in. */
export function reviewHabits(inputs: ReviewInputs, monday: string): ReviewHabit[] {
  const sunday = shiftISO(monday, 6)
  return inputs.habits.flatMap((h) => {
    const ticks = new Set(inputs.habitDays.filter((d) => d.habit_id === h.id && d.date >= monday && d.date <= sunday).map((d) => d.date))
    const done = ticks.size
    const days = 7 - emptyDaysOff(inputs.timeOff, monday, sunday, ticks)
    if (done === 0 && (h.created > sunday || days === 0)) return []
    return [{ id: h.id, name: h.name, emoji: h.emoji, done, target: Math.min(h.per_week ?? 7, days) }]
  })
}

export function weeklyReview(
  inputs: ReviewInputs,
  monday: string,
  split: SplitConfig,
  targets: NutritionTarget[],
): WeeklyReview {
  const target = latestActiveTarget(targets, shiftISO(monday, 6))
  return {
    week: monday,
    current: weekNumbers(inputs, monday),
    previous: weekNumbers(inputs, shiftISO(monday, -7)),
    days: reviewDays(inputs, monday),
    habits: reviewHabits(inputs, monday),
    trainingTarget: plannedDays(split, monday, inputs.timeOff, new Set(inputs.sessionDates)).filter(Boolean).length,
    foodTarget: target ? { calories: target.calories, proteinG: target.protein_g } : null,
  }
}
