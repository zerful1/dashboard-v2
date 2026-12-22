import { outranks } from './bodyweight'
import { daysBetweenISO, shiftISO } from './date'

/** One logged set, as the lift stats read it. */
export interface LiftSetRow {
  session_id: string
  date: string
  /** Its session's snapshotted name, never read back through the split. */
  day_name: string
  exercise_name: string
  set_number: number
  /** On a bodyweight set, the added weight: 0 is plain bodyweight. */
  weight_kg: number
  /** The counted reps: the lower side of a single-sided set. */
  reps: number
  reps_left: number | null
  reps_right: number | null
  is_bodyweight: boolean
}

/** A set with its session's date: what a "best" is shown as. */
export interface DatedSet {
  date: string
  weight_kg: number
  reps: number
  reps_left: number | null
  reps_right: number | null
  is_bodyweight: boolean
}

/** One session of one lift: its best set, and that set's value. */
export interface SessionBest {
  session_id: string
  date: string
  best: DatedSet
  /** Epley estimated 1RM in kg, or reps for a bodyweight-only lift, where added weight is compared first (beats). */
  value: number
}

export type LiftStatus = 'moving' | 'new' | 'stalled' | 'back' | 'old'

export interface LiftProgress {
  name: string
  status: LiftStatus
  /** The span's best set, first reached; null when the span holds no value. */
  best: DatedSet | null
  /** Moving: the rise over prior's best. Back: the fall from the span's best. A fraction. */
  change: number | null
  /** In place of `change` when a bodyweight lift's added weight is what moved, in kg: no body weight to take a share of. */
  addedKg?: number
  /** Stalled: whole weeks since the span's best was first reached. */
  weeksSinceBest: number | null
  lastDate: string
  /** The day names it was logged under in the span, for Stats' filter. */
  days: string[]
}

export interface LiftChartPoint {
  date: string
  /** The day's heaviest weighted set in kg; for a bodyweight-only lift its most added kg, or its most reps if none was ever added. */
  value: number
  /** A new high within the span: drawn white. */
  isBest: boolean
  /** The set plotted: the line is its weight and the bar under it its counted reps. */
  set: DatedSet
}

export interface LiftSession {
  session_id: string
  date: string
  sets: LiftSetRow[]
}

export interface LiftDetail {
  progress: LiftProgress
  bodyweightOnly: boolean
  /** A bodyweight-only lift with weight added on a charted day: the points are added kg, not reps. */
  addedWeight: boolean
  /** The all-time best, only when it beats the span's (or the span has none). */
  allTime: DatedSet | null
  points: LiftChartPoint[]
  /** The span held no session, so the chart is the lift's whole history. */
  chartAll: boolean
  /** Every session of the lift, newest first, its sets in order. */
  sessions: LiftSession[]
}

/** The windows, counted back from `today`, inclusive. */
const RECENT_DAYS = 42
const PRIOR_DAYS = 182
const OLD_DAYS = 56

const epley = (s: { weight_kg: number; reps: number }) => s.weight_kg * (1 + s.reps / 30)

const dated = (s: LiftSetRow): DatedSet => ({
  date: s.date,
  weight_kg: s.weight_kg,
  reps: s.reps,
  reps_left: s.reps_left,
  reps_right: s.reps_right,
  is_bodyweight: s.is_bodyweight,
})

/** Whether `a` is the better session: on a bodyweight lift more added weight wins, whatever the reps. */
const beats = (a: SessionBest, b: SessionBest) =>
  a.best.is_bodyweight && a.best.weight_kg !== b.best.weight_kg ? a.best.weight_kg > b.best.weight_kg : a.value > b.value

/** What moved between two sessions: the added weight if that differs, else the value as a fraction. */
const moved = (from: SessionBest, to: SessionBest): Pick<LiftProgress, 'change' | 'addedKg'> =>
  to.best.is_bodyweight && to.best.weight_kg !== from.best.weight_kg
    ? { change: null, addedKg: to.best.weight_kg - from.best.weight_kg }
    : { change: (to.value - from.value) / from.value }

/** Well under the best. With less weight added, only if the reps didn't rise: a lighter, longer set may be as good. */
const wellUnder = (s: SessionBest, best: SessionBest) =>
  s.best.is_bodyweight && s.best.weight_kg !== best.best.weight_kg
    ? s.best.weight_kg < best.best.weight_kg && s.best.reps <= best.best.reps
    : // A hair of tolerance, so exactly 95% counts however Epley rounds.
      s.value <= best.value * 0.95 + 1e-9

/** The best session; the earliest on a tie, because sessions arrive oldest first. */
const highest = (xs: SessionBest[]) => xs.reduce<SessionBest | null>((m, s) => (!m || beats(s, m) ? s : m), null)

function windows(today: string) {
  const recentStart = shiftISO(today, -(RECENT_DAYS - 1))
  return { recentStart, priorStart: shiftISO(recentStart, -PRIOR_DAYS) }
}

function groupBy<T>(xs: T[], key: (x: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>()
  for (const x of xs) {
    const k = key(x)
    const g = m.get(k)
    if (g) g.push(x)
    else m.set(k, [x])
  }
  return m
}

const lastDateOf = (sets: LiftSetRow[]) => sets.reduce((m, s) => (s.date > m ? s.date : m), sets[0]!.date)

/** Each session's best set, oldest first: by added weight then reps if every set is bodyweight, else Epley over weighted sets. */
export function sessionBests(sets: LiftSetRow[]): { bodyweightOnly: boolean; sessions: SessionBest[] } {
  const bodyweightOnly = sets.length > 0 && sets.every((s) => s.is_bodyweight)
  const value = (s: LiftSetRow) => (bodyweightOnly ? s.reps : epley(s))
  const counted = bodyweightOnly ? sets : sets.filter((s) => !s.is_bodyweight)
  const sessions = [...groupBy(counted, (s) => s.session_id).values()].map((group) => {
    const better = (a: LiftSetRow, b: LiftSetRow) => (bodyweightOnly ? outranks(a, b) : value(a) > value(b))
    const top = group.reduce((b, s) => (better(s, b) || (!better(b, s) && s.set_number < b.set_number) ? s : b))
    return { session_id: top.session_id, date: top.date, best: dated(top), value: value(top) }
  })
  sessions.sort((a, b) => a.date.localeCompare(b.date))
  return { bodyweightOnly, sessions }
}

/** One lift's status from its session bests, oldest first, and its last date. */
export function liftStatus(
  name: string,
  sessions: SessionBest[],
  lastDate: string,
  today: string,
  days: string[] = [],
): LiftProgress {
  const { recentStart, priorStart } = windows(today)
  const span = sessions.filter((s) => s.date >= priorStart && s.date <= today)
  const best = highest(span)
  const base = { name, best: best?.best ?? null, change: null, weeksSinceBest: null, lastDate, days }

  if (daysBetweenISO(lastDate, today) >= OLD_DAYS) return { ...base, status: 'old' }
  const recentBest = highest(span.filter((s) => s.date >= recentStart))
  const priorBest = highest(span.filter((s) => s.date < recentStart))
  if (recentBest && !priorBest) return { ...base, status: 'new' }
  if (recentBest && priorBest && beats(recentBest, priorBest)) {
    return { ...base, status: 'moving', ...moved(priorBest, recentBest) }
  }
  const last3 = span.slice(-3)
  if (best && span.length >= 3 && last3.every((s) => wellUnder(s, best))) {
    return { ...base, status: 'back', ...moved(best, highest(last3)!) }
  }
  return {
    ...base,
    status: 'stalled',
    weeksSinceBest: best ? Math.floor(daysBetweenISO(best.date, today) / 7) : null,
  }
}

/** The day names a lift was logged under in the span, as stored with each session. */
function liftDays(sets: LiftSetRow[], today: string): string[] {
  const { priorStart } = windows(today)
  return [...new Set(sets.filter((s) => s.date >= priorStart && s.date <= today).map((s) => s.day_name))].sort()
}

/** Every lift's status: the Stats overview, the most recently trained first. */
export function liftProgress(rows: LiftSetRow[], today: string): LiftProgress[] {
  return [...groupBy(rows, (r) => r.exercise_name).entries()]
    .map(([name, sets]) => liftStatus(name, sessionBests(sets).sessions, lastDateOf(sets), today, liftDays(sets, today)))
    .sort((a, b) => b.lastDate.localeCompare(a.lastDate) || a.name.localeCompare(b.name))
}

/** One lift's detail, from its sets, by the same rule as the overview. */
export function liftDetail(name: string, sets: LiftSetRow[], today: string): LiftDetail | null {
  if (sets.length === 0) return null
  const { bodyweightOnly, sessions: bests } = sessionBests(sets)
  const progress = liftStatus(name, bests, lastDateOf(sets), today, liftDays(sets, today))

  const { priorStart } = windows(today)
  const span = bests.filter((s) => s.date >= priorStart && s.date <= today)
  const spanBest = highest(span)
  const allBest = highest(bests)
  const allTime = allBest && (!spanBest || beats(allBest, spanBest)) ? allBest.best : null

  // A lift with nothing in the span (most v1-era lifts) charts its whole history instead.
  const chartAll = span.length === 0
  const charted = new Set((chartAll ? bests : span).map((s) => s.session_id))
  // The chart plots what was lifted, not Epley, which would draw above anything on the bar.
  const addedWeight = bodyweightOnly && sets.some((s) => charted.has(s.session_id) && s.weight_kg > 0)
  const plotted = (s: LiftSetRow) => (bodyweightOnly && !addedWeight ? s.reps : s.weight_kg)
  // One point per date: two sessions of one lift on a day (two day types) are one day trained.
  const byDate = new Map<string, LiftSetRow>()
  for (const s of sets) {
    if (!charted.has(s.session_id) || (s.is_bodyweight && !bodyweightOnly)) continue
    const held = byDate.get(s.date)
    // Heavier wins, then more reps at one weight, so the bar's reps match the plotted set.
    if (!held || outranks(s, held)) byDate.set(s.date, s)
  }
  // A new high outranks every earlier day by the same rule; more reps at a lighter weight is not.
  let running: LiftSetRow | null = null
  const points = [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, s]) => {
      const isBest = !running || outranks(s, running)
      if (isBest) running = s
      return { date, value: Math.round(plotted(s) * 10) / 10, isBest, set: dated(s) }
    })

  const sessions = [...groupBy(sets, (s) => s.session_id).values()]
    .map((g) => ({
      session_id: g[0]!.session_id,
      date: g[0]!.date,
      sets: [...g].sort((a, b) => a.set_number - b.set_number),
    }))
    .sort((a, b) => b.date.localeCompare(a.date))

  return { progress, bodyweightOnly, addedWeight, allTime, points, chartAll, sessions }
}
