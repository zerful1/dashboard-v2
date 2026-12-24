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
  setWord,
  shiftISO,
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
    // Names whose last word alone would say something else.
    ['Copenhagen Plank', 'adductors'],
    ['Suitcase Carry', 'obliques'],
    ['Overhead Carry', 'front-delts'],
    ['Jefferson Curl', 'lower-back hamstrings'],
    ['Reverse Nordic', 'quads'],
    ['GHD Raise', 'hamstrings'],
    ['Bird Dog', 'lower-back'],
    ['Turkish Get-Up', 'abs front-delts'],
    ['Bear Crawl', 'abs'],
    ['Hanging Knee Hip Raise', 'abs'],
    ['Ab Fallout', 'abs'],
    ['Jackknife', 'abs'],
    ['Ball Slams', 'abs'],
    ['Landmine 180', 'obliques'],
    ['Rotary Torso Machine', 'obliques'],
    ['L-Sit Pull-Ups', 'lats'],
    ['L-Sit', 'abs'],
    ['Box Jump', 'quads glutes'],
    ['Jump Squat', 'quads glutes'],
    ['Lateral Hops', undefined],
    ['Tyre Flip', 'glutes hamstrings'],
    ['Sled Pull', 'quads'],
    ['Wall Ball', 'quads glutes'],
    ['Clean and Press', 'front-delts'],
    ['Power Clean', 'glutes hamstrings'],
    ['Kettlebell Halo', 'front-delts'],
    ['Handstand Hold', 'front-delts'],
    ['Tuck Planche', 'front-delts'],
    ['Front Lever', 'lats'],
    ['Scapular Pull-Up', 'upper-back'],
    ['Y Raise', 'side-delts rear-delts'],
    ['W Raises', 'rear-delts'],
    ['Pec Deck (Reverse)', 'rear-delts'],
    ['Cable Fly Reverse Grip', 'chest'],
    ['Narrow Grip Bench Press', 'triceps chest'],
    ['Log Press', 'front-delts'],
    ['DB Skulls', 'triceps'],
    ['Wrist Pronation', 'forearms'],
    ['Reverse Hyper', 'glutes hamstrings'],
    ['Kettlebell Swings', 'glutes hamstrings'],
    ['External Rotation', 'rear-delts'],
    ['Internal Cable Rotation', 'rear-delts'],
    ['Cable Rotation', 'obliques'],
    ['Bridging', 'glutes'],
    ['Push Jerk', 'front-delts'],
    ['Dumbbell Pullover', 'lats'],
    // Only the last word to go by.
    ['Upper Back Row', 'upper-back'],
    ['Smith Machine Press', 'chest'],
    ['Dumbbell Raises', 'side-delts'],
    ['Plate Raise', 'front-delts'],
    ['Strict Press', 'front-delts'],
    ['Arnie Press', 'front-delts'],
    ['Rear Pec Deck', 'rear-delts'],
    ['Delt Fly', 'rear-delts'],
    ['Side Delt Fly', 'side-delts'],
    ['Ham Raise', 'hamstrings'],
    ['Hip Press', 'glutes'],
    ['21s', 'biceps'],
    ['Peck Deck', 'chest'],
    ['Latpull', 'lats'],
    ['Roman Chair', 'lower-back'],
    ['Roman Chair Sit Up', 'abs'],
    ['Twists', 'obliques'],
    ['Trap Machine', 'traps'],
    ['Hamstring Machine', 'hamstrings'],
    ['Lower Back Machine', 'lower-back'],
    // Shorthand and joined words.
    ['OH Press', 'front-delts'],
    ['OH Tricep Ext', 'triceps'],
    ['Rev Fly', 'rear-delts'],
    ['Rev Curl', 'biceps forearms'],
    ['Leg Ext', 'quads'],
    ['Tri Pushdown', 'triceps'],
    ['Sumo DL', 'glutes hamstrings'],
    ['CGBP', 'triceps chest'],
    ['Mil Press', 'front-delts'],
    ['BTN Press', 'front-delts'],
    ['T2B', 'abs'],
    ['Hammy Curl', 'hamstrings'],
    ['Benchpress', 'chest'],
    ['Legpress', 'quads'],
    ['Hammercurls', 'biceps forearms'],
    ['Calfraises', 'calves'],
  ])('%s: %s', (name, expected) => {
    expect(main(name)).toBe(expected)
  })

  it.each([
    // A letter wrong, one missing, one too many, two swapped, one held down.
    ['Leg Extansion', 'Leg Extension'],
    ['Lying Hamstrng Curl', 'Lying Hamstring Curl'],
    ['Overrhead Press', 'Overhead Press'],
    ['Lying Hamstirng Curl', 'Lying Hamstring Curl'],
    ['Pulll Ups', 'Pull Ups'],
    ['Sholder Press', 'Shoulder Press'],
    ['Revese Fly', 'Reverse Fly'],
    ['Cruches', 'Crunches'],
    ['Hip Thrsuts', 'Hip Thrusts'],
  ])('reads %s as %s', (typed, meant) => {
    expect(guessMuscles(typed)).toEqual(guessMuscles(meant))
    expect(guessMuscles(meant)).not.toBeNull()
  })

  it('leaves a word alone that is only near another', () => {
    // "chins", "hammer" and "abductor", each a letter away.
    expect(main('Bench Press With Chains')).toBe('chest')
    expect(main('Jammer Press')).toBe('front-delts')
    expect(main('Hip Adductor')).toBe('adductors')
    expect(main('Hip Abductor')).toBe('abductors')
  })

  it('says nothing for a name it does not know, rather than guess', () => {
    expect(guessMuscles('Burpees')).toBeNull()
    expect(guessMuscles('Machine 4')).toBeNull()
    expect(guessMuscles('')).toBeNull()
  })

  it.each(['Neck Curl', 'Neck Side Bend', 'Tibialis Raise', 'Hip Flexor Raise', 'Calf Stretch', 'Foam Rolling Quads', 'Incline Walk', 'Treadmill Incline Walk', 'Stairmaster', 'Rowing Machine'])('knows %s works nothing on the map', (name) => {
    expect(guessMuscles(name)).toEqual({ main: [], also: [] })
  })

  it('keeps a lift that only shares a word with cardio', () => {
    expect(main('Incline Bench')).toBe('chest')
    expect(main('Walking Lunges')).toBe('quads glutes')
    expect(main("Farmer's Walk")).toBe('forearms')
    expect(main('Box Jumps')).toBe('quads glutes')
  })

  it('knows behind the neck is not a neck lift', () => {
    expect(main('Behind the Neck Press')).toBe('front-delts')
    expect(main('Behind the Neck Machine Pulldown')).toBe('lats')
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
    // A little is not none, and one set in four weeks is not half a set a week.
    expect([0.125, 0.25, 0.49].map(halves)).toEqual(['<½', '<½', '<½'])
  })

  it('says set or sets by the figure it shows, not the one behind it', () => {
    expect([0, 0.25, 0.5, 1, 1.125, 1.5, 2].map((n) => `${halves(n)} ${setWord(n)}`)).toEqual(['0 sets', '<½ set', '½ set', '1 set', '1 set', '1½ sets', '2 sets'])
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

  it('knows sets were logged, even those that work nothing here', () => {
    const neck = [day(TODAY, 'Neck Curl', 2)]
    expect(muscleTotals(neck, [], TODAY, TODAY).logged).toBe(true)
    expect(muscleTotals(neck, [], '2026-12-01', '2026-12-23').logged).toBe(false)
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
    expect(lastWorked(days, [], 'traps', TODAY)).toEqual([
      { name: 'Deadlift', date: '2026-12-01' },
      { name: 'Barbell Shrugs', date: '2026-11-20' },
    ])
    // The user's own answer comes before the guess here too.
    const own = [{ exercise_name: 'Barbell Shrugs', main: ['upper-back' as const], also: [] }]
    expect(lastWorked(days, own, 'traps', TODAY).map((l) => l.name)).toEqual(['Deadlift'])
    expect(lastWorked(days, own, 'upper-back', TODAY)).toEqual([{ name: 'Barbell Shrugs', date: '2026-11-20' }])
  })

  it('leaves out a day still to come, as every figure does', () => {
    const days = [day('2026-12-20', 'Dumbbell Curl', 3), day('2026-12-25', 'Dumbbell Curl', 3), day('2026-12-25', 'Preacher Curl', 3)]
    expect(lastWorked(days, [], 'biceps', TODAY)).toEqual([{ name: 'Dumbbell Curl', date: '2026-12-20' }])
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

  it('averages four weeks only once there are four, and shows the sets so far until then', () => {
    const days = [bench('2026-12-11', 4), bench('2026-12-23', 4)]
    expect(muscleMap({ first: '2026-12-11', days }, [], [], TODAY, 'month')).toMatchObject({ averaged: false, perWeek: { chest: 8 } })
    expect(muscleMap({ first: '2026-11-27', days }, [], [], TODAY, 'month')).toMatchObject({ averaged: true, perWeek: { chest: 2 } })
  })

  // 8 days hold two of a lift done weekly, which is not two a week.
  it('calls a steady week usual, however few weeks came before it', () => {
    for (let age = 1; age <= 60; age++) {
      const first = shiftISO(TODAY, -age)
      const days = Array.from({ length: 12 }, (_, i) => shiftISO(first, i * 7)).filter((d) => d <= TODAY).map((d) => bench(d, 9))
      const usual = muscleMap({ first, days }, [], [], TODAY, 'week').usual
      expect([age, usual && usual.chest]).toEqual([age, age < 20 ? null : 9])
    }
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
