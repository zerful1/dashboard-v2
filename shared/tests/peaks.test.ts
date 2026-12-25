import { describe, it, expect } from 'vitest'
import { habitsOn, monthPeaks, type RecordEvent } from '../src'

const record = (date: string, exercise_name: string, weightKg: number, previousKg: number): RecordEvent =>
  ({ date, exercise_name, heaviest: { weightKg, reps: 8, previousKg } })

describe('monthPeaks', () => {
  it("takes each month's biggest step up, measured against the weight before it", () => {
    const peaks = monthPeaks([record('2026-03-20', 'Squat', 105, 100), record('2026-03-04', 'Curl', 12, 10), record('2026-02-01', 'Row', 50, 45)])
    expect(peaks).toEqual([
      { date: '2026-02-01', exercise_name: 'Row', weightKg: 50, reps: 8, biggest: true },
      { date: '2026-03-04', exercise_name: 'Curl', weightKg: 12, reps: 8, biggest: true },
    ])
  })

  it('names a lift once a year, unless the month has no other', () => {
    const peaks = monthPeaks([
      record('2026-01-05', 'Curl', 12, 10), record('2026-02-05', 'Curl', 15, 12), record('2026-02-06', 'Squat', 105, 100),
      record('2026-03-05', 'Curl', 16, 15), record('2027-01-05', 'Curl', 20, 16), record('2027-01-06', 'Row', 51, 50),
    ])
    expect(peaks.map((p) => p.exercise_name)).toEqual(['Curl', 'Squat', 'Curl', 'Curl'])
    // February's curl went up by a quarter and the squat by a twentieth, so the squat isn't called the biggest.
    expect(peaks.map((p) => p.biggest)).toEqual([true, false, true, true])
  })

  it('counts only a heavier set', () => {
    expect(monthPeaks([{ date: '2026-01-05', exercise_name: 'Dip', added: { addedKg: 10, reps: 5, previousKg: 0 } }])).toEqual([])
  })
})

describe('habitsOn', () => {
  it('counts the habits added by that day, and never fewer than were done', () => {
    const habits = [{ created_at: '2026-01-10T09:00:00Z' }, { created_at: '2026-02-01T09:00:00Z' }]
    expect(habitsOn(habits, '2026-01-10', 0)).toBe(1)
    expect(habitsOn(habits, '2026-02-01', 1)).toBe(2)
    expect(habitsOn(habits, '2026-01-01', 1)).toBe(1)
  })
})
