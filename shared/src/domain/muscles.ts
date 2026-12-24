import { daysBetweenISO, shiftISO } from './date'
import { emptyDaysOff, type OffSpan } from './timeOff'

/** The muscles the map can show. Saved corrections name these, so an id is never reused or renamed. */
export const MUSCLES = [
  'chest', 'front-delts', 'side-delts', 'rear-delts', 'biceps', 'triceps', 'forearms',
  'traps', 'upper-back', 'lats', 'lower-back', 'abs', 'obliques',
  'glutes', 'quads', 'hamstrings', 'adductors', 'abductors', 'calves',
] as const

export type Muscle = (typeof MUSCLES)[number]

/** Each muscle in the words a lifter would use. */
export const MUSCLE_NAMES: Record<Muscle, string> = {
  chest: 'Chest',
  'front-delts': 'Front shoulder',
  'side-delts': 'Side shoulder',
  'rear-delts': 'Rear shoulder',
  biceps: 'Biceps',
  triceps: 'Triceps',
  forearms: 'Forearms',
  traps: 'Traps',
  'upper-back': 'Upper back',
  lats: 'Lats',
  'lower-back': 'Lower back',
  abs: 'Abs',
  obliques: 'Obliques',
  glutes: 'Glutes',
  quads: 'Quads',
  hamstrings: 'Hamstrings',
  adductors: 'Inner thigh',
  abductors: 'Outer hip',
  calves: 'Calves',
}

/** What an exercise works: a set counts whole for each of `main` and half for each of `also`. */
export interface Worked {
  main: Muscle[]
  also: Muscle[]
}

/** The user's own answer for an exercise, in place of the app's guess. Both empty keeps it off the map. */
export interface ExerciseMuscles extends Worked {
  exercise_name: string
}

/** How many sets of one exercise a day holds. */
export interface SetCount {
  date: string
  exercise_name: string
  sets: number
}

/** GET /api/workouts/set-counts: each day's sets since a date, and the first day the user ever logged one. */
export interface SetCounts {
  first: string | null
  days: SetCount[]
}

const works = (main: string, also = ''): Worked => ({
  main: main.split(' ').filter(Boolean) as Muscle[],
  also: also.split(' ').filter(Boolean) as Muscle[],
})

/**
 * What a name says it works. The first match wins, so a particular name stands above the general word inside it:
 * "leg curl" above "curl", "lat raise" above "lat".
 */
const RULES: [RegExp, Worked][] = [
  // Nothing on the map.
  [/^neck$|\bneck (curls?|extensions?|flexions?|harness|bridges?|raises?|rotations?|resistance|exercises?)\b|\bhip flex(ors?|ions?)\b/, works('')],

  [/\bshrugs?\b/, works('traps')],
  [/\b(russians?|wood ?chop\w*|side bends?|obliques?|side (planks?|bridges?|crunch(es)?)|(torso|trunk|cable|landmine|seated|plate) (twists?|rotations?)|pallof|windmills?)\b/, works('obliques', 'abs')],
  [/\b(crunch(es)?|sit ?ups?|planks?|abs?|abdominals?|roll ?outs?|hollow|dead ?bugs?|cores?|heel (taps?|touch(es)?))\b/, works('abs', 'obliques')],

  // Legs and hips
  [/\b(ad+uct(ion|or)s?|inner thighs?|copenhagens?)\b/, works('adductors')],
  [/\b(ab+d?uct(ion|or)s?|outer thighs?|clam ?shells?|fire hydrants?|(monster|crab|lateral|banded|band) walks?|side (lying )?leg (lifts?|raises?))\b/, works('abductors', 'glutes')],
  [/\b(cal(f|ves?|fs)|soleus|toe (press(es)?|raises?)|heel raises?|tib(ialis)? (anterior )?raises?|tibialis)\b/, works('calves')],
  [/\b(nordics?|(leg|hams?|hamstrings?) curls?|glute ham|ghr)\b/, works('hamstrings')],
  [/\b((leg|knee) extensions?|quads?|sissy|wall sits?)\b/, works('quads')],
  [/\btriceps?\b.*\b(dips?|push ?ups?)\b|\b(bench|diamond|close grip) (dips?|push ?ups?)\b/, works('triceps', 'chest front-delts')],
  [/\btriceps?\b/, works('triceps')],
  [/\b(wrists?|forearms?|farmers?|finger curls?|grip(pers?| (trainer|strength|crush\w*))|(dead|bar) hangs?|plate pinch(es)?|(suitcase|loaded) carr(y|ies))\b/, works('forearms')],
  [/\b(step ?ups?|split squats?|lunges?|bulgarians?|bss)\b/, works('quads glutes', 'hamstrings')],
  [/\b((legs?|knees?) (raises?|ups?|tucks?|lifts?|pull ins?)|(knees?|toes?|elbows?) to (bar|elbows?|chest|knees?)|toe touch(es)?|captains? chair|(flutter|scissor) kicks?|v ?ups?|v ?sits?|l ?sits?|mountain climbers?|dragon flags?)\b/, works('abs')],
  [/\b(rdls?|sldls?|romanians?|stiff ?leg(ged)?|straight ?leg(ged)? dead|good ?mornings?)\b/, works('hamstrings', 'glutes lower-back')],
  [/\breverse hyper/, works('glutes hamstrings', 'lower-back')],
  // "45 Extension" is the 45 degree back extension bench.
  [/\b((back|lumbar|spinal|trunk|torso) (extensions?|raises?)|hyper ?extensions?|hypers?|supermans?)\b|\b45\b.*\bextensions?\b/, works('lower-back', 'glutes hamstrings')],
  [/\b(glute|leg|legged|cable|donkey|hip) (\w+ )?kick ?backs?\b|\bdonkey kicks?\b/, works('glutes', 'hamstrings')],
  [/\b(hip (thrusts?|extensions?|lifts?|raises?)|glutes?|bridges?|pull ?throughs?|frog pumps?)\b/, works('glutes', 'hamstrings')],
  [/\bsumo dead/, works('glutes hamstrings', 'quads adductors lower-back')],
  [/\b(trap|hex) bar dead/, works('quads glutes', 'hamstrings lower-back traps')],
  [/\b(dead ?lifts?|rack pulls?|block pulls?)\b/, works('hamstrings glutes lower-back', 'traps forearms')],
  [/\bswings?\b/, works('glutes hamstrings', 'lower-back')],
  [/\bleg press(es)?\b/, works('quads', 'glutes')],
  [/\b(squats?|pendulums?|pistols?|hacks?|sled push(es)?|prowler)\b/, works('quads', 'glutes adductors')],
  [/\b(box|broad) jumps?\b/, works('quads glutes', 'calves')],

  // Shoulders
  [/\b((internal|external) rotations?|cuban)\b/, works('rear-delts')],
  [/\b(hand ?stand|pike) push/, works('front-delts', 'side-delts triceps')],
  [/\brear (delts?|deltoids?|laterals?|(\w+ )?(fl[yi]e?s?|raises?))\b|\b(back|reverse) (\w+ )?(fl[yi]e?s?|pecs?|butterfl(y|ies)|cross ?overs?)\b|\bface ?pulls?\b|\bbent ?over (\w+ )?(laterals?|raises?|fl[yi]e?s?)\b|\bpull ?aparts?\b/, works('rear-delts', 'upper-back')],
  [/\b(upright (\w+ )?rows?|high pulls?)\b/, works('side-delts traps')],
  [/\bfront\b.*\braises?\b|\bfront (delts?|deltoids?)\b/, works('front-delts')],
  // Some people write "lateral pulldown", and mean the lats.
  [/\blaterals?\b(?! (pull|row))|\bside (delts?|deltoids?)\b|\b(lats?|side|shoulder|delts?) (\w+ )?raises?\b|\b(y|lu) raises?\b|\bscaptions?\b/, works('side-delts')],
  [/\bthrusters?\b/, works('quads glutes', 'front-delts triceps')],
  [/\b(cleans?|snatch(es)?)\b/, works('glutes hamstrings', 'quads traps front-delts')],
  [/\bjerks?\b/, works('front-delts', 'side-delts triceps quads')],

  // Arms and back
  [/\b(straight|stiff) ?arms?\b|\blats? (\w+ )?(push|press) ?downs?\b/, works('lats')],
  [/\b(push ?downs?|press ?downs?|skull ?crushers?|kick ?backs?|(jm|french|tate) press|extensions?)\b/, works('triceps')],
  [/\bclose ?grip\b.*\b(bench|press|push)\b|\b(bench|press|push ?ups?)\b.*\bclose ?grip\b|\b(pin|board) press(es)?\b/, works('triceps chest', 'front-delts')],
  [/\bpull ?overs?\b/, works('lats', 'chest')],
  [/\bmuscle ?ups?\b/, works('lats', 'chest triceps')],
  [/\b(pull ?downs?|pull ?ups?|chin ?ups?|chins?|lats?|rope climbs?)\b/, works('lats', 'biceps upper-back')],
  [/\bupper back\b/, works('upper-back', 'lats rear-delts biceps')],
  [/\b(rows?|rowing|bench pulls?|t ?bars?)\b/, works('lats upper-back', 'biceps rear-delts')],
  [/\b(reverse|hammer|zottman) (\w+ )*curls?\b|\bhammers?\b(?!.*\b(grip|press|bench)\b)/, works('biceps forearms')],
  [/\b(curls?|biceps?|preachers?)\b/, works('biceps', 'forearms')],

  // Chest, then whatever is left that says "press"
  [/\b(fl[yi]e?s?|pecs?|cross ?overs?|butterfl(y|ies)|svend)\b/, works('chest', 'front-delts')],
  [/\bdips?\b/, works('chest triceps', 'front-delts')],
  [/\b(ohp|military|arnolds?|(push|z|bradford|viking|landmine) press|behind (the )?neck|(shoulders?|over ?head) (\w+ )*press(es)?)\b/, works('front-delts', 'side-delts triceps')],
  [/\b(bench|chest|incline|decline|flat|floor press|push ?ups?|press ?ups?)\b/, works('chest', 'front-delts triceps')],
  [/\b(standing|seated|alternating|kettlebell|kb) (\w+ )*press(es)?\b/, works('front-delts', 'side-delts triceps')],
  [/\bpress(es)?\b/, works('chest', 'front-delts triceps')],
  [/\braises?\b/, works('side-delts')],
  [/\btwists?\b/, works('obliques', 'abs')],
  [/\btraps?\b(?! bar)/, works('traps')],
  [/\bhamstrings?\b/, works('hamstrings')],
  [/\blower back\b/, works('lower-back')],
]

/** What an exercise's name says it works; null when it says nothing the app knows. */
export function guessMuscles(name: string): Worked | null {
  const said = name
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    // The machine maker, and its split-arm range: neither says which muscle.
    .replace(/\bhammer strength\b|\biso ?lateral\b/g, ' ')
    .replace(/extention/g, 'extension')
    .replace(/\s+/g, ' ')
    .trim()
  return RULES.find(([rule]) => rule.test(said))?.[1] ?? null
}

/** The user's own answer for an exercise if they gave one, else the guess. */
export function musclesOf(name: string, own: readonly ExerciseMuscles[]): Worked | null {
  return own.find((o) => o.exercise_name === name) ?? guessMuscles(name)
}

const listed = (words: string[]) =>
  words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}` : (words[0] ?? '')

/** "Works chest. Front shoulder and triceps help." Empty when it works nothing. */
export function worksText({ main, also }: Worked): string {
  const names = (list: Muscle[]) => listed(list.filter((m) => m in MUSCLE_NAMES).map((m) => MUSCLE_NAMES[m].toLowerCase()))
  const helped = names(also)
  const lead = names(main)
  // "Triceps help" but "the chest helps": only the names already plural take the plural verb.
  const plural = also.length > 1 || /s$/.test(helped)
  return [
    lead && `Works ${lead}.`,
    helped && `${helped[0]!.toUpperCase()}${helped.slice(1)} ${plural ? 'help' : 'helps'}.`,
  ].filter(Boolean).join(' ')
}

/** To the nearest half: 9½, 12. Anything above none is at least ½. */
export function halves(n: number): string {
  const twice = n > 0 ? Math.max(1, Math.round(n * 2)) : 0
  const whole = Math.floor(twice / 2)
  return twice % 2 === 0 ? String(whole) : `${whole || ''}½`
}

/** One lift's part in a muscle's total. */
export interface MuscleLift {
  name: string
  /** The sets logged, not halved. */
  sets: number
  /** Whether the muscle is what the lift is for; if not, its sets count half. */
  main: boolean
}

export interface MuscleTotals {
  /** Sets on each muscle, a helping one counted half. */
  sets: Record<Muscle, number>
  /** What each total is made of, the most first. */
  lifts: Record<Muscle, MuscleLift[]>
  /** Lifts whose name says nothing, and nobody has said. */
  unplaced: string[]
}

const each = <V>(value: () => V) => Object.fromEntries(MUSCLES.map((m) => [m, value()])) as Record<Muscle, V>

/** The share of a lift's sets that counts for a muscle. */
export const counted = (l: Pick<MuscleLift, 'sets' | 'main'>): number => (l.main ? l.sets : l.sets / 2)

/** Adds up the sets of every day from `from` to `to`, both included. */
export function muscleTotals(days: readonly SetCount[], own: readonly ExerciseMuscles[], from: string, to: string): MuscleTotals {
  const byLift = new Map<string, number>()
  for (const d of days) {
    if (d.date >= from && d.date <= to) byLift.set(d.exercise_name, (byLift.get(d.exercise_name) ?? 0) + d.sets)
  }
  const sets = each(() => 0)
  const lifts = each((): MuscleLift[] => [])
  const unplaced: string[] = []
  for (const [name, n] of byLift) {
    const worked = musclesOf(name, own)
    if (!worked) {
      unplaced.push(name)
      continue
    }
    for (const main of [true, false]) {
      for (const m of main ? worked.main : worked.also) {
        // A restored file could name a muscle this version doesn't have.
        if (!(m in sets)) continue
        const lift = { name, sets: n, main }
        sets[m] += counted(lift)
        lifts[m].push(lift)
      }
    }
  }
  for (const m of MUSCLES) lifts[m].sort((a, b) => counted(b) - counted(a) || a.name.localeCompare(b.name))
  return { sets, lifts, unplaced: unplaced.sort((a, b) => a.localeCompare(b)) }
}

/** The lifts that work a muscle and the last day each was logged, the latest first. */
export function lastWorked(days: readonly SetCount[], own: readonly ExerciseMuscles[], muscle: Muscle): { name: string; date: string }[] {
  const last = new Map<string, string>()
  for (const { exercise_name, date } of days) if (date > (last.get(exercise_name) ?? '')) last.set(exercise_name, date)
  return [...last]
    .filter(([name]) => {
      const worked = musclesOf(name, own)
      return worked?.main.includes(muscle) || worked?.also.includes(muscle)
    })
    .map(([name, date]) => ({ name, date }))
    .sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name))
}

/** A muscle's sets in each of the last weeks: 7 days at a time, the ones ending `today` last. */
export function weeklySets(days: readonly SetCount[], own: readonly ExerciseMuscles[], muscle: Muscle, today: string, weeks: number): number[] {
  return Array.from({ length: weeks }, (_, i) => {
    const to = shiftISO(today, -7 * (weeks - 1 - i))
    return muscleTotals(days, own, shiftISO(to, -6), to).sets[muscle]
  })
}

/** The days a muscle's figures come from. */
export const WEEK_DAYS = 7
export const MONTH_DAYS = 28

export interface MuscleMap extends MuscleTotals {
  /** Sets a week: the last 7 days as they are, or the average over 4 weeks. */
  perWeek: Record<Muscle, number>
  /** For the last 7 days: the average of the 4 weeks before them. Null with under two of those to go on. */
  usual: Record<Muscle, number> | null
}

/** Weeks to divide by from `from` to `to`: days off with nothing logged aren't training weeks. */
function weeksIn(counts: SetCounts, off: readonly OffSpan[], from: string, to: string): number {
  const trained = new Set(counts.days.map((d) => d.date))
  return (daysBetweenISO(from, to) + 1 - emptyDaysOff(off, from, to, trained)) / 7
}

/** Everything the map shows of one span ending `today`. The averages start no earlier than the first set ever logged. */
export function muscleMap(
  counts: SetCounts,
  own: readonly ExerciseMuscles[],
  off: readonly OffSpan[],
  today: string,
  span: 'week' | 'month',
): MuscleMap {
  const since = (days: number) => {
    const from = shiftISO(today, 1 - days)
    return counts.first && counts.first > from ? counts.first : from
  }
  const average = (from: string, to: string, least: number) => {
    const weeks = weeksIn(counts, off, from, to)
    if (weeks < least) return null
    const { sets } = muscleTotals(counts.days, own, from, to)
    return Object.fromEntries(MUSCLES.map((m) => [m, sets[m] / weeks])) as Record<Muscle, number>
  }

  if (span === 'month') {
    const totals = muscleTotals(counts.days, own, shiftISO(today, 1 - MONTH_DAYS), today)
    // Someone three days in has done three days' sets, not nine days' worth a week.
    return { ...totals, perWeek: average(since(MONTH_DAYS), today, 1) ?? totals.sets, usual: null }
  }
  const totals = muscleTotals(counts.days, own, shiftISO(today, 1 - WEEK_DAYS), today)
  const before = shiftISO(today, -WEEK_DAYS)
  return { ...totals, perWeek: totals.sets, usual: average(since(WEEK_DAYS + MONTH_DAYS), before, 2) }
}
