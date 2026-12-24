import { describe, it, expect } from 'vitest'
import {
  counted,
  guessMuscles,
  halves,
  lastWorked,
  MUSCLES,
  MUSCLE_NAMES,
  muscleMap,
  musclesOf,
  muscleTotals,
  weeklySets,
  worksText,
  type SetCounts,
} from '../src'

const TODAY = '2026-12-24'
const main = (name: string) => guessMuscles(name)?.main.join(' ')

describe('what an exercise works, from its name', () => {
  it.each([
    // The demo's own lifts, which are most of what a split holds.
    ['Bench Press', 'chest'],
    ['Incline Dumbbell Press', 'chest'],
    ['Machine Shoulder Press', 'front-delts'],
    ['Cable Lateral Raises', 'side-delts'],
    ['V Bar Tricep Extension', 'triceps'],
    ['Lat Pulldown', 'lats'],
    ['Seated Cable Row', 'lats upper-back'],
    ['Unilateral Machine Row', 'lats upper-back'],
    ['Machine Preacher Curl', 'biceps'],
    ['Pull Ups', 'lats'],
    ['Hack Squat', 'quads'],
    ['Leg Extension', 'quads'],
    ['Seated Leg Curl', 'hamstrings'],
    ['45 Extension', 'lower-back'],
    ['Standing Calf Raises', 'calves'],
    ['Leg Press', 'quads'],
    ['Romanian Deadlift', 'hamstrings'],
    ['Bulgarian Split Squats', 'quads glutes'],
    ['Machine Adduction', 'adductors'],
    ['T Bar Row', 'lats upper-back'],
    // A particular name inside a general one.
    ['Lat Raises', 'side-delts'],
    ['Lateral Pulldown', 'lats'],
    ['Lat Pushdown', 'lats'],
    ['Straight-Arm Pushdown', 'lats'],
    ['Seated Chest Press', 'chest'],
    ['Seated Dumbbell Press', 'front-delts'],
    ['Seated Calf Press', 'calves'],
    ['Leg Press Calf Raise', 'calves'],
    ['Cable Kickback', 'glutes'],
    ['Cable Tricep Kickback', 'triceps'],
    ['Reverse Pec Deck', 'rear-delts'],
    ['Pec Deck', 'chest'],
    ['Reverse Crunch', 'abs'],
    ['Side Plank', 'obliques'],
    ['Side Lying Leg Raise', 'abductors'],
    ['Hanging Leg Raise', 'abs'],
    ['Reverse Wrist Curl', 'forearms'],
    ['Close Grip Bench Press', 'triceps chest'],
    ['Bench Press (Close Grip)', 'triceps chest'],
    ['Bench Dips', 'triceps'],
    ['Chest Supported Row', 'lats upper-back'],
    ['Incline Hammer Curl', 'biceps forearms'],
    ['Upright Row', 'side-delts traps'],
    ['Single Leg RDL', 'hamstrings'],
    ['Leg Lift', 'abs'],
    ['Trap Bar Deadlift', 'quads glutes'],
    ['Trap Bar Shrug', 'traps'],
    ['Dead Bug', 'abs'],
    ['Deadlift', 'hamstrings glutes lower-back'],
    // Hammer Strength is a maker, and ISO-Lateral its machines.
    ['Hammer Strength Incline', 'chest'],
    ['Hammer Curls', 'biceps forearms'],
    ['Iso-Lateral Chest Press', 'chest'],
    ['ISO Lateral High Row', 'lats upper-back'],
    // As typed.
    ['leg extention', 'quads'],
    ['CALVE RAISES', 'calves'],
    ["Farmer's Walk", 'forearms'],
    ['pull-ups', 'lats'],
    ['Lateral Raise (Dumbbell)', 'side-delts'],
    ['OHP', 'front-delts'],
    ['DB flyes', 'chest'],
  ])('%s: %s', (name, expected) => {
    expect(main(name)).toBe(expected)
  })

  it('says nothing for a name it does not know, rather than guess', () => {
    expect(guessMuscles('Burpees')).toBeNull()
    expect(guessMuscles('Machine 4')).toBeNull()
    expect(guessMuscles('')).toBeNull()
  })

  it('knows a neck lift works nothing on the map', () => {
    expect(guessMuscles('Neck Curl')).toEqual({ main: [], also: [] })
  })

  it('never has one muscle as both the point and the help', () => {
    for (const name of ['Bench Press', 'Deadlift', 'Sumo Deadlift', 'Dips', 'Clean and Press', 'Muscle Up', 'Thruster', 'Squat', 'Row', 'Face Pull']) {
      const { main: point, also } = guessMuscles(name)!
      expect(point.filter((m) => also.includes(m))).toEqual([])
      for (const m of [...point, ...also]) expect(MUSCLES).toContain(m)
    }
  })

  it('takes the user’s own answer over the guess, for that exercise alone', () => {
    const own = [{ exercise_name: 'Bench Press', main: ['triceps' as const], also: [] }]
    expect(musclesOf('Bench Press', own)?.main).toEqual(['triceps'])
    expect(musclesOf('Incline Dumbbell Press', own)?.main).toEqual(['chest'])
  })
})

describe('the words for it', () => {
  it('says what it works and what helps', () => {
    expect(worksText({ main: ['chest'], also: ['front-delts', 'triceps'] })).toBe('Works chest. Front shoulder and triceps help.')
    expect(worksText({ main: ['chest', 'triceps'], also: ['front-delts'] })).toBe('Works chest and triceps. Front shoulder helps.')
    expect(worksText({ main: ['lats'], also: ['chest', 'biceps', 'abs'] })).toBe('Works lats. Chest, biceps and abs help.')
    expect(worksText({ main: ['chest'], also: ['triceps'] })).toBe('Works chest. Triceps help.')
    expect(worksText({ main: ['quads'], also: [] })).toBe('Works quads.')
    expect(worksText({ main: [], also: ['forearms'] })).toBe('Forearms help.')
    expect(worksText({ main: [], also: [] })).toBe('')
  })

  it('has a name for every muscle', () => {
    expect(Object.keys(MUSCLE_NAMES).sort()).toEqual([...MUSCLES].sort())
  })

  it('writes halves as halves', () => {
    expect([0, 0.5, 1, 9.5, 12, 9.2, 9.3, 9.75].map(halves)).toEqual(['0', '½', '1', '9½', '12', '9', '9½', '10'])
    // A little is not none.
    expect(halves(0.1)).toBe('½')
  })
})

describe('adding up the sets', () => {
  const day = (date: string, exercise_name: string, sets: number) => ({ date, exercise_name, sets })

  it('counts a set whole for what the lift is for and half for what helps', () => {
    const { sets, lifts } = muscleTotals([day('2026-12-23', 'Bench Press', 3)], [], '2026-12-18', TODAY)
    expect(sets.chest).toBe(3)
    expect(sets.triceps).toBe(1.5)
    expect(sets['front-delts']).toBe(1.5)
    expect(sets.lats).toBe(0)
    expect(lifts.triceps).toEqual([{ name: 'Bench Press', sets: 3, main: false }])
  })

  it('puts a lift’s days together, and its parts add up to the total', () => {
    const { sets, lifts } = muscleTotals(
      [day('2026-12-19', 'Bench Press', 3), day('2026-12-23', 'Bench Press', 4), day('2026-12-23', 'V Bar Tricep Extension', 5)],
      [],
      '2026-12-18',
      TODAY,
    )
    expect(lifts.triceps).toEqual([
      { name: 'V Bar Tricep Extension', sets: 5, main: true },
      { name: 'Bench Press', sets: 7, main: false },
    ])
    expect(lifts.triceps.reduce((n, l) => n + counted(l), 0)).toBe(sets.triceps)
    expect(sets.triceps).toBe(8.5)
  })

  it('leaves out the days either side of the span', () => {
    const days = [day('2026-12-17', 'Bench Press', 9), day('2026-12-18', 'Bench Press', 1), day(TODAY, 'Bench Press', 2), day('2026-12-25', 'Bench Press', 9)]
    expect(muscleTotals(days, [], '2026-12-18', TODAY).sets.chest).toBe(3)
  })

  it('names the lifts it cannot place, and counts them nowhere', () => {
    const { sets, unplaced } = muscleTotals([day(TODAY, 'Burpees', 3), day(TODAY, 'Neck Curl', 2)], [], TODAY, TODAY)
    expect(unplaced).toEqual(['Burpees'])
    expect(Object.values(sets).every((n) => n === 0)).toBe(true)
  })

  it('ignores a muscle it does not have, as a restored file could name one', () => {
    const own = [{ exercise_name: 'Bench Press', main: ['wing' as never, 'chest' as const], also: [] }]
    const { sets } = muscleTotals([day(TODAY, 'Bench Press', 3)], own, TODAY, TODAY)
    expect(sets.chest).toBe(3)
    expect(Object.keys(sets)).toHaveLength(MUSCLES.length)
    expect(worksText(own[0]!)).toBe('Works chest.')
  })
})

describe('one muscle over the weeks', () => {
  const day = (date: string, exercise_name: string, sets: number) => ({ date, exercise_name, sets })

  it('adds up 7 days at a time, the last of them today', () => {
    const days = [
      day(TODAY, 'Bench Press', 3),
      day('2026-12-18', 'V Bar Tricep Extension', 2),
      day('2026-12-17', 'Bench Press', 4),
      day('2026-12-11', 'Bench Press', 2),
      day('2026-12-03', 'Bench Press', 9),
    ]
    // 4 to 10 December, 11 to 17, 18 to 24. Bench only helps.
    expect(weeklySets(days, [], 'triceps', TODAY, 3)).toEqual([0, 3, 3.5])
  })

  it('agrees with the figure for the last 7 days', () => {
    const days = [day('2026-12-18', 'Bench Press', 4), day('2026-12-17', 'Bench Press', 9)]
    expect(weeklySets(days, [], 'chest', TODAY, 12).at(-1)).toBe(muscleMap({ first: '2026-01-01', days }, [], [], TODAY, 'week').perWeek.chest)
  })

  it('knows when each lift that works a muscle was last done, the latest first', () => {
    const days = [
      day('2026-10-05', 'Barbell Shrugs', 3),
      day('2026-11-20', 'Barbell Shrugs', 3),
      day('2026-12-01', 'Deadlift', 3),
      day('2026-12-10', 'Bench Press', 3),
    ]
    expect(lastWorked(days, [], 'traps')).toEqual([
      { name: 'Deadlift', date: '2026-12-01' },
      { name: 'Barbell Shrugs', date: '2026-11-20' },
    ])
    // The user's own answer comes before the guess here too.
    const own = [{ exercise_name: 'Barbell Shrugs', main: ['upper-back' as const], also: [] }]
    expect(lastWorked(days, own, 'traps').map((l) => l.name)).toEqual(['Deadlift'])
    expect(lastWorked(days, own, 'upper-back')).toEqual([{ name: 'Barbell Shrugs', date: '2026-11-20' }])
  })
})

describe('the map over a week and over four', () => {
  const bench = (date: string, sets: number) => ({ date, exercise_name: 'Bench Press', sets })
  // Four a week in each of the four weeks before, ten in the last 7 days.
  const counts: SetCounts = {
    first: '2026-01-05',
    days: [bench('2026-11-20', 4), bench('2026-11-27', 4), bench('2026-12-04', 4), bench('2026-12-11', 4), bench('2026-12-23', 10)],
  }

  it('is the last 7 days as they are, beside the four weeks before them', () => {
    const map = muscleMap(counts, [], [], TODAY, 'week')
    expect(map.perWeek.chest).toBe(10)
    expect(map.usual?.chest).toBe(4)
    expect(map.lifts.chest).toEqual([{ name: 'Bench Press', sets: 10, main: true }])
  })

  it('is a week’s average over four weeks', () => {
    const map = muscleMap(counts, [], [], TODAY, 'month')
    // 27 November to 24 December holds 4 + 4 + 4 + 10.
    expect(map.sets.chest).toBe(22)
    expect(map.perWeek.chest).toBe(5.5)
    expect(map.usual).toBeNull()
  })

  it('leaves days off with nothing logged out of the average, and keeps one that was trained on', () => {
    // 1 to 14 December off, but bench was logged on the 4th and the 11th: 12 empty days of 28.
    const off = [{ start_date: '2026-12-01', end_date: '2026-12-14' }]
    expect(muscleMap(counts, [], off, TODAY, 'month').perWeek.chest).toBeCloseTo(22 / (16 / 7))
    // Before them: 20 November to 17 December, the same 12 days empty.
    expect(muscleMap(counts, [], off, TODAY, 'week').usual?.chest).toBeCloseTo(16 / (16 / 7))
  })

  it('starts the averages at the first set ever logged', () => {
    const days = [bench('2026-12-11', 4), bench('2026-12-23', 4)]
    // 14 days of training, not 28.
    expect(muscleMap({ first: '2026-12-11', days }, [], [], TODAY, 'month').perWeek.chest).toBe(4)
    expect(muscleMap({ first: '2026-06-01', days }, [], [], TODAY, 'month').perWeek.chest).toBe(2)
  })

  it('does not stretch a first few days into a week', () => {
    const map = muscleMap({ first: '2026-12-22', days: [bench('2026-12-22', 3)] }, [], [], TODAY, 'month')
    expect(map.perWeek.chest).toBe(3)
  })

  it('has no usual with under two weeks behind it', () => {
    const since = (first: string) => muscleMap({ first, days: [bench(first, 3), bench(TODAY, 3)] }, [], [], TODAY, 'week').usual
    expect(since('2026-12-05')).toBeNull()
    expect(since('2026-12-04')?.chest).toBe(1.5)
    expect(since('2026-12-20')).toBeNull()
  })

  it('has nothing to show for an account with no sets', () => {
    const map = muscleMap({ first: null, days: [] }, [], [], TODAY, 'month')
    expect(Object.values(map.perWeek).every((n) => n === 0)).toBe(true)
    expect(map.unplaced).toEqual([])
  })
})
