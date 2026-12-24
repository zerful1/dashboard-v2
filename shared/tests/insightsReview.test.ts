import { describe, it, expect } from 'vitest'
import { reviewDays, reviewHabits, weekNumbers, weeklyReview, type ReviewInputs } from '../src/domain/insights/review'
import { DEFAULT_SPLIT } from '../src/domain/splitRotation'
import type { NutritionTarget } from '../src/types'
import { periodRows } from '../src/domain/weight'

// 2026-09-21 is a Monday; its week runs to Sunday 2026-09-27.
const empty: ReviewInputs = { sessionDates: [], sets: [], food: [], weights: [], habits: [], habitDays: [], timeOff: [] }
const set = (date: string, weight_kg: number, reps: number, is_bodyweight = false) =>
  ({ date, weight_kg, reps, is_bodyweight })
const target = (effective_from: string, calories: number, protein_g: number): NutritionTarget => ({
  id: effective_from, user_id: 'u', effective_from, goal_mode: 'cut', calories, protein_g, fat_g: 70, carbs_g: 200,
  created_at: `${effective_from}T00:00:00Z`,
})

describe('weekNumbers', () => {
  it("gives the Weight page's week average, so the two screens agree", () => {
    // Mean 79.85: its float shows 79.8 at toFixed(1), where the Weight page rounds to 79.9.
    const kgs = [80.5, 79.2, 79.9, 79.8]
    const weights = kgs.map((weight_kg, i) => ({ date: `2026-09-2${4 - i}`, weight_kg }))
    const points = weights.map((w) => ({ date: w.date, kg: w.weight_kg }))
    const week = periodRows(points, 'week', '2026-09-21', '2026-09-30').find((r) => r.start === '2026-09-21')
    expect(week?.kind === 'period' && week.average).toBe(79.9)
    expect(weekNumbers({ ...empty, weights }, '2026-09-21').weight.average).toBe(79.9)
  })

  it('counts training days, sets and volume, leaving bodyweight sets out of volume', () => {
    const n = weekNumbers({
      ...empty,
      sessionDates: ['2026-09-22', '2026-09-24', '2026-09-24', '2026-09-28'],
      sets: [set('2026-09-22', 60, 5), set('2026-09-24', 62.5, 4), set('2026-09-24', 0, 10, true), set('2026-09-24', 10, 6, true), set('2026-09-28', 70, 5)],
    }, '2026-09-21')
    expect(n.training).toEqual({ days: 2, sets: 4, volume: 550 })
  })

  it('reads a week with no food as not logged, never as zero', () => {
    expect(weekNumbers(empty, '2026-09-21').food).toEqual({ daysLogged: 0, avgKcal: null, avgProteinG: null })
  })

  it('averages food over the days logged, not over seven', () => {
    const n = weekNumbers({
      ...empty,
      food: [
        { date: '2026-09-22', calories: 1000, protein_g: 80 },
        { date: '2026-09-22', calories: 1400, protein_g: 100 },
        { date: '2026-09-25', calories: 2000, protein_g: 160 },
      ],
    }, '2026-09-21')
    expect(n.food).toEqual({ daysLogged: 2, avgKcal: 2200, avgProteinG: 170 })
  })

  it('averages the weigh-ins inside the week only', () => {
    const n = weekNumbers({
      ...empty,
      weights: [{ date: '2026-09-20', weight_kg: 90 }, { date: '2026-09-22', weight_kg: 78 }, { date: '2026-09-27', weight_kg: 77 }],
    }, '2026-09-21')
    expect(n.weight).toEqual({ average: 77.5, weighIns: 2 })
    expect(weekNumbers(empty, '2026-09-21').weight).toEqual({ average: null, weighIns: 0 })
  })
})

describe('weeklyReview', () => {
  it('pairs the week with the one before it, across a month end', () => {
    const r = weeklyReview({ ...empty, sessionDates: ['2026-09-23', '2026-09-30', '2026-10-02'] }, '2026-09-28', DEFAULT_SPLIT, [])
    expect(r.week).toBe('2026-09-28')
    expect(r.current.training.days).toBe(2)
    expect(r.previous.training.days).toBe(1)
  })

  it('takes the training target from the split and the food target in force on the Sunday', () => {
    const r = weeklyReview(empty, '2026-09-21', DEFAULT_SPLIT, [target('2026-06-09', 2402, 180), target('2026-09-25', 2600, 190)])
    expect(r.trainingTarget).toBe(5)
    expect(r.foodTarget).toEqual({ calories: 2600, proteinG: 190 })
    expect(weeklyReview(empty, '2026-09-21', DEFAULT_SPLIT, []).foodTarget).toBeNull()
  })
})

describe('reviewDays', () => {
  const inputs: ReviewInputs = {
    ...empty,
    sessionDates: ['2026-09-21', '2026-09-23', '2026-09-28'],
    food: [
      { date: '2026-09-22', calories: 1000, protein_g: 80 },
      { date: '2026-09-22', calories: 1400, protein_g: 100 },
      { date: '2026-09-20', calories: 9999, protein_g: 1 },
    ],
    weights: [
      { date: '2026-09-21', weight_kg: 80.4 },
      { date: '2026-09-27', weight_kg: 79.9 },
      { date: '2026-09-28', weight_kg: 70 },
    ],
  }

  it('gives the seven days from the Monday, each with its training, calories and weigh-in', () => {
    expect(reviewDays(inputs, '2026-09-21')).toEqual([
      { date: '2026-09-21', trained: true, kcal: null, weightKg: 80.4 },
      { date: '2026-09-22', trained: false, kcal: 2400, weightKg: null },
      { date: '2026-09-23', trained: true, kcal: null, weightKg: null },
      { date: '2026-09-24', trained: false, kcal: null, weightKg: null },
      { date: '2026-09-25', trained: false, kcal: null, weightKg: null },
      { date: '2026-09-26', trained: false, kcal: null, weightKg: null },
      { date: '2026-09-27', trained: false, kcal: null, weightKg: 79.9 },
    ])
  })

  it('is what the weekly review returns as its days', () => {
    expect(weeklyReview(inputs, '2026-09-21', DEFAULT_SPLIT, []).days).toEqual(reviewDays(inputs, '2026-09-21'))
  })
})

describe('reviewHabits', () => {
  const habit = (id: string, over: Partial<ReviewInputs['habits'][number]> = {}) =>
    ({ id, name: id, emoji: null, per_week: null, created: '2026-08-01', ...over })
  const on = (habit_id: string, ...dates: string[]) => dates.map((date) => ({ habit_id, date }))

  it("counts each habit's days in the week, of 7 or of its own target", () => {
    const inputs = {
      ...empty,
      habits: [habit('Stretch'), habit('Run', { per_week: 3 })],
      habitDays: [...on('Stretch', '2026-09-20', '2026-09-21', '2026-09-27', '2026-09-28'), ...on('Run', '2026-09-22', '2026-09-24')],
    }
    expect(reviewHabits(inputs, '2026-09-21')).toEqual([
      { id: 'Stretch', name: 'Stretch', emoji: null, done: 2, target: 7 },
      { id: 'Run', name: 'Run', emoji: null, done: 2, target: 3 },
    ])
    expect(weeklyReview(inputs, '2026-09-21', DEFAULT_SPLIT, []).habits).toHaveLength(2)
  })

  it('shows a missed week as 0, but not one from before the habit was added', () => {
    const inputs = { ...empty, habits: [habit('Stretch', { created: '2026-09-27' })] }
    expect(reviewHabits(inputs, '2026-09-21').map((h) => h.done)).toEqual([0])
    expect(reviewHabits(inputs, '2026-09-14')).toEqual([])
  })

  it('keeps an earlier week the habit was ticked in', () => {
    const inputs = { ...empty, habits: [habit('Stretch', { created: '2026-10-05' })], habitDays: on('Stretch', '2026-09-22') }
    expect(reviewHabits(inputs, '2026-09-21').map((h) => h.done)).toEqual([1])
  })
})
