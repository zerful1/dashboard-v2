import type { WorkoutSession } from '../types'
import { shiftISO } from './date'
import {
  type SplitConfig,
  getDayName,
  getTodayDayType,
  mondayIndex,
} from './splitRotation'

export interface HomeToday {
  /** null on a rest day. */
  dayType: number | null
  /** 'Push', or 'Rest day' when there is nothing scheduled. */
  label: string
  isRest: boolean
  /** A session row exists for today — it has been started. */
  started: boolean
}

export interface HomeWeek {
  /** Distinct dates with a session, inside this Mon–Sun window. */
  logged: number
  /** Training days in the split — non-rest slots in `week`. */
  target: number
  /** Monday-first, one flag per day: was a session logged that day. */
  days: boolean[]
}

export interface HomeOverview {
  today: HomeToday
  week: HomeWeek
  /** Newest session overall, or null before anything is logged. */
  lastSession: WorkoutSession | null
}

/** Home's training overview; `sessions` must be NEWEST FIRST and `today` is passed in, never derived. */
export function deriveHome(
  split: SplitConfig,
  sessions: WorkoutSession[],
  today: string,
): HomeOverview {
  // Built from parts, not parsed: `new Date('2026-08-26')` is UTC and lands a day early behind it.
  const [y, m, d] = today.split('-').map(Number)
  const weekdayIdx = mondayIndex(new Date(y!, m! - 1, d!))
  const monday = shiftISO(today, -weekdayIdx)

  const dayType = getTodayDayType(split, new Date(y!, m! - 1, d!))
  const isRest = dayType === 'rest'

  // Distinct dates: two sessions on one day is one day trained.
  const datesTrained = new Set(sessions.map((s) => s.date))

  const days: boolean[] = []
  for (let i = 0; i < 7; i++) days.push(datesTrained.has(shiftISO(monday, i)))

  return {
    today: {
      dayType: isRest ? null : (dayType as number),
      label: isRest ? 'Rest day' : getDayName(split, dayType as number),
      isRest,
      started: datesTrained.has(today),
    },
    week: {
      logged: days.filter(Boolean).length,
      target: split.week.filter((slot) => slot !== 'rest').length,
      days,
    },
    // The last session that happened, not today's: on a rest day it is deliberately in the past.
    lastSession: sessions[0] ?? null,
  }
}

/** The day's exercises, then any others logged that day (an old split's, or one since removed), as Gym lists them. */
export function dayLifts(exerciseNames: string[], loggedNames: string[]): string[] {
  return [...new Set([...exerciseNames, ...loggedNames])]
}

export interface WorkoutProgress {
  /** Exercises in today's workout (dayLifts). */
  total: number
  /** Of those, how many have at least one set today. */
  done: number
  /** Sets logged today, on any exercise. */
  sets: number
  /** Cardio entries in today's session. */
  cardio: number
  started: boolean
  /** Every exercise on the day's own list has a set (any set if it is empty), or cardio with no sets. */
  finished: boolean
}

/** `loggedNames` holds one exercise_name per set logged today, so its length is the set count. */
export function workoutProgress(exerciseNames: string[], loggedNames: string[], cardio = 0): WorkoutProgress {
  const logged = new Set(loggedNames)
  const sets = loggedNames.length
  return {
    total: dayLifts(exerciseNames, loggedNames).length,
    done: logged.size,
    sets,
    cardio,
    started: sets > 0 || cardio > 0,
    finished: sets === 0 ? cardio > 0 : exerciseNames.every((n) => logged.has(n)),
  }
}

export interface TodaysWorkout {
  dayType: number
  label: string
}

/** A session logged today wins (the scheduled day's first, else newest) under its snapshotted name. */
export function todaysWorkout(
  scheduled: TodaysWorkout | null,
  sessions: WorkoutSession[],
  today: string,
): TodaysWorkout | null {
  const logged = sessions.filter((s) => s.date === today)
  if (scheduled && logged.some((s) => s.day_type === scheduled.dayType)) return scheduled
  const newest = [...logged].sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
  if (newest) return { dayType: newest.day_type, label: newest.day_name }
  return scheduled
}

export type HomeTop = 'weigh-in' | 'workout' | 'food'

/** Home's top slot: weigh-in, then workout, then food; a `null` (failed) source never claims it. */
export function nextUp(input: {
  weighedInToday: boolean | null
  isRest: boolean
  workout: { finished: boolean } | null
}): HomeTop {
  if (input.weighedInToday === false) return 'weigh-in'
  if (!input.isRest && input.workout !== null && !input.workout.finished) return 'workout'
  return 'food'
}
