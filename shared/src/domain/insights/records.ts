import { outranks } from '../bodyweight'

/** One set with the date of its session: all a record needs. */
export interface RecordSetRow {
  date: string
  exercise_name: string
  weight_kg: number
  reps: number
  is_bodyweight: boolean
}

export interface RecordEvent {
  date: string
  exercise_name: string
  heaviest?: { weightKg: number; reps: number; previousKg: number }
  e1rm?: { valueKg: number; previousKg: number }
  /** The most weight ever added to a bodyweight set; previousKg is 0 from plain bodyweight. */
  added?: { addedKg: number; reps: number; previousKg: number }
  /** `addedKg` when the reps were done with weight added, against the same added weight. */
  reps?: { reps: number; previous: number; addedKg?: number }
}

// Compared at the 0.5 kg it is shown at, so a "record" always reads as one.
const roundHalf = (kg: number) => Math.round(kg * 2) / 2
/** The estimated 1RM of a set. */
export const epley = (s: Pick<RecordSetRow, 'weight_kg' | 'reps'>) => s.weight_kg * (1 + s.reps / 30)

/** Every time an exercise beat its own best, newest first. */
export function recordEvents(rows: RecordSetRow[]): RecordEvent[] {
  const byExercise = new Map<string, Map<string, RecordSetRow[]>>()
  for (const r of rows) {
    const days = byExercise.get(r.exercise_name) ?? new Map<string, RecordSetRow[]>()
    // Keyed by date, so two sessions on one day count as one.
    days.set(r.date, [...(days.get(r.date) ?? []), r])
    byExercise.set(r.exercise_name, days)
  }

  const events: RecordEvent[] = []
  for (const [exercise_name, days] of byExercise) {
    let heaviest: number | null = null
    let e1rm: number | null = null
    let bodyweightBest: RecordSetRow | null = null
    for (const date of [...days.keys()].sort()) {
      const sets = days.get(date)!
      const weighted = sets.filter((s) => !s.is_bodyweight)
      const event: RecordEvent = { date, exercise_name }
      // A measure's first appearance is its baseline, not a record.
      if (weighted.length) {
        const top = weighted.reduce((a, b) =>
          b.weight_kg > a.weight_kg || (b.weight_kg === a.weight_kg && b.reps > a.reps) ? b : a)
        if (heaviest !== null && top.weight_kg > heaviest) {
          event.heaviest = { weightKg: top.weight_kg, reps: top.reps, previousKg: heaviest }
        }
        if (heaviest === null || top.weight_kg > heaviest) heaviest = top.weight_kg
      }
      const eligible = weighted.filter((s) => s.reps >= 2 && s.reps <= 10)
      if (eligible.length) {
        const best = roundHalf(Math.max(...eligible.map(epley)))
        if (e1rm !== null && best > e1rm) event.e1rm = { valueKg: best, previousKg: e1rm }
        if (e1rm === null || best > e1rm) e1rm = best
      }
      const bodyweight = sets.filter((s) => s.is_bodyweight)
      if (bodyweight.length) {
        // More added weight beats more reps; reps only compare at the same added weight.
        const best = bodyweight.reduce((a, b) => (outranks(b, a) ? b : a))
        if (bodyweightBest && best.weight_kg > bodyweightBest.weight_kg) {
          event.added = { addedKg: best.weight_kg, reps: best.reps, previousKg: bodyweightBest.weight_kg }
        } else if (bodyweightBest && outranks(best, bodyweightBest)) {
          event.reps = {
            reps: best.reps, previous: bodyweightBest.reps, ...(best.weight_kg > 0 ? { addedKg: best.weight_kg } : {}),
          }
        }
        if (!bodyweightBest || outranks(best, bodyweightBest)) bodyweightBest = best
      }
      if (event.heaviest || event.e1rm || event.added || event.reps) events.push(event)
    }
  }
  return events.sort((a, b) => b.date.localeCompare(a.date) || a.exercise_name.localeCompare(b.exercise_name))
}
