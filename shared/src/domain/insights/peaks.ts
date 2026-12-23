import type { RecordEvent } from './records'

/** The record a month is remembered by. */
export interface MonthPeak {
  date: string
  exercise_name: string
  weightKg: number
  reps: number
}

/** Each month's biggest step up in a lift's heaviest set, oldest first. A lift is named once a year while others have records too. */
export function monthPeaks(events: readonly RecordEvent[]): MonthPeak[] {
  const months = new Map<string, { step: number; peak: MonthPeak }[]>()
  for (const { date, exercise_name, heaviest: h } of events) {
    if (!h || h.previousKg <= 0) continue
    const month = date.slice(0, 7)
    const at = { step: h.weightKg / h.previousKg, peak: { date, exercise_name, weightKg: h.weightKg, reps: h.reps } }
    months.set(month, [...(months.get(month) ?? []), at])
  }
  const named = new Set<string>()
  return [...months.keys()].sort().map((month) => {
    const key = (p: MonthPeak) => `${month.slice(0, 4)} ${p.exercise_name}`
    const best = months.get(month)!.sort((a, b) => b.step - a.step || a.peak.date.localeCompare(b.peak.date))
    const { peak } = best.find((b) => !named.has(key(b.peak))) ?? best[0]!
    named.add(key(peak))
    return peak
  })
}
