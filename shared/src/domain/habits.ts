import { daysBetweenISO, mondayOf, shiftISO } from './date'
import { emptyDaysOff, type OffSpan } from './timeOff'
import type { HabitMonth, HabitSummary } from '../types'

/** The strip's days: the 7 ending `today`, oldest first. */
export function lastSevenDays(today: string): string[] {
  return Array.from({ length: 7 }, (_, i) => shiftISO(today, i - 6))
}

const INITIALS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

/** "M" for a Monday. UTC arithmetic on the string's own fields, so no local-midnight shift. */
export function weekdayInitial(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  return INITIALS[new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay()]!
}

/** Days done this week, Monday to today: always inside the strip's 7 days. */
export function doneThisWeek(h: Pick<HabitSummary, 'recent'>, today: string): number {
  const monday = mondayOf(today)
  return h.recent.filter(d => d >= monday && d <= today).length
}

/** Optimistic summary after marking `date`. Only today's tick, or for a weekly habit one that meets or
 *  unmeets this week, moves the streak; the rest awaits the refetch. */
export function markDay(h: HabitSummary, date: string, done: boolean, today: string): HabitSummary {
  // The month view marks days older than the strip, which the summary doesn't hold.
  if (date > today || date < shiftISO(today, -6)) return h
  if (h.recent.includes(date) === done) return h
  const recent = done ? [...h.recent, date].sort() : h.recent.filter(d => d !== date)
  const met = (r: string[]) => (h.per_week === null ? r.includes(today) : doneThisWeek({ recent: r }, today) >= h.per_week)
  const streak = Math.max(0, h.streak + Number(met(recent)) - Number(met(h.recent)))
  return { ...h, recent, streak }
}

/** How many habits there were to do on a day: those added by then, and never fewer than were done. */
export function habitsOn(habits: readonly Pick<HabitSummary, 'created_at'>[], date: string, done: number): number {
  return Math.max(done, habits.filter(h => h.created_at.slice(0, 10) <= date).length)
}

/** The month view's half of the same optimistic tick. `best` awaits the refetch. */
export function markMonthDay(m: HabitMonth, date: string, done: boolean): HabitMonth {
  if (m.days.includes(date) === done) return m
  return { ...m, days: done ? [...m.days, date].sort() : m.days.filter(d => d !== date) }
}

/** "3-day streak", or "3-week streak" for a weekly habit. */
export function streakText(streak: number, perWeek: number | null): string {
  return `${streak}-${perWeek === null ? 'day' : 'week'} streak`
}

/** This week's target for a weekly habit, as the weekly review counts it: no more than the days left after empty days off. */
export function weekTarget(perWeek: number, recent: readonly string[], today: string, off: readonly OffSpan[]): number {
  const monday = mondayOf(today)
  return Math.min(perWeek, 7 - emptyDaysOff(off, monday, shiftISO(monday, 6), new Set(recent)))
}

/** "2 of 3 this week", or "4 this week, aim 3" once past it; null for a daily habit. */
export function weekText(h: Pick<HabitSummary, 'recent' | 'per_week'>, today: string, off: readonly OffSpan[] = []): string | null {
  if (h.per_week === null) return null
  const target = weekTarget(h.per_week, h.recent, today, off)
  if (target === 0) return 'Off this week'
  const done = doneThisWeek(h, today)
  return done > target ? `${done} this week, aim ${target}` : `${done} of ${target} this week`
}

/** A 'YYYY-MM' moved by whole months. */
export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y!, m! - 1 + by, 1)).toISOString().slice(0, 7)
}

/** A month's grid, Monday first: `blanks` empty cells before the 1st, then each day. */
export function monthGrid(month: string): { blanks: number; days: string[] } {
  const first = `${month}-01`
  const length = daysBetweenISO(first, `${shiftMonth(month, 1)}-01`)
  return {
    blanks: daysBetweenISO(mondayOf(first), first),
    days: Array.from({ length }, (_, i) => shiftISO(first, i)),
  }
}
