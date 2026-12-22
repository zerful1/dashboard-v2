import { mondayOf, shiftISO } from './date'

/** Run of consecutive days ending today or yesterday; `today` is passed in, never read from the clock. */
export function calculateStreak(completedDates: string[], today: string): number {
  if (completedDates.length === 0) return 0

  // Future-dated entries must not manufacture a streak.
  const relevant = completedDates
    .filter(d => d <= today)
    .sort((a, b) => b.localeCompare(a))

  return runTo(relevant, today, 1)
}

/** The run ending at `now` or one step before it, over dates newest first and `step` days apart. */
function runTo(dates: string[], now: string, step: number): number {
  const latest = dates[0]
  // An unlogged today, or a week not met yet, is not yet a break.
  if (latest !== now && latest !== shiftISO(now, -step)) return 0

  let streak = 1
  for (let i = 1; i < dates.length; i++) {
    if (dates[i] !== shiftISO(dates[i - 1]!, -step)) break
    streak++
  }
  return streak
}

/** The longest run over dates newest first and `step` days apart. */
function longestRun(dates: string[], step: number): number {
  let best = 0
  let run = 0
  dates.forEach((d, i) => {
    run = i > 0 && d === shiftISO(dates[i - 1]!, -step) ? run + 1 : 1
    best = Math.max(best, run)
  })
  return best
}

/** The Mondays of the weeks with at least `perWeek` days done, newest first, nothing after `today`. */
function weeksMet(completedDates: string[], perWeek: number, today: string): string[] {
  const counts = new Map<string, number>()
  for (const d of completedDates) {
    if (d > today) continue
    const monday = mondayOf(d)
    counts.set(monday, (counts.get(monday) ?? 0) + 1)
  }
  return [...counts].filter(([, n]) => n >= perWeek).map(([monday]) => monday).sort((a, b) => b.localeCompare(a))
}

/** Days in a row for a daily habit (`perWeek` null), else Monday-to-Sunday weeks in a row that met it. */
export function habitStreak(completedDates: string[], perWeek: number | null, today: string): number {
  if (perWeek === null) return calculateStreak(completedDates, today)
  return runTo(weeksMet(completedDates, perWeek, today), mondayOf(today), 7)
}

/** The longest habitStreak there has been, over the whole history. */
export function bestStreak(completedDates: string[], perWeek: number | null, today: string): number {
  if (perWeek !== null) return longestRun(weeksMet(completedDates, perWeek, today), 7)
  return longestRun(completedDates.filter(d => d <= today).sort((a, b) => b.localeCompare(a)), 1)
}
