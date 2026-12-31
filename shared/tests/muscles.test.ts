import { describe, it, expect } from "vitest";
import {
  counted,
  guessMuscles,
  halves,
  halvesOf,
  lastDay,
  lastWorked,
  MUSCLES,
  MUSCLE_NAMES,
  muscleFigures,
  musclesOf,
  muscleTotals,
  setWord,
  shiftISO,
  weeklySets,
  wholeWeeks,
  worksText,
  type SetCounts,
} from "../src";

const TODAY = "2026-12-24";
const main = (name: string) => guessMuscles(name)?.main.join(" ");

describe("what an exercise works, from its name", () => {
  it.each([
    // The demo's own lifts, which are most of what a split holds.
    ["Bench Press", "chest"],
    ["Incline Dumbbell Press", "chest"],
    ["Machine Shoulder Press", "front-delts"],
    ["Cable Lateral Raises", "side-delts"],
    ["V Bar Tricep Extension", "triceps"],
    ["Lat Pulldown", "lats"],
    ["Seated Cable Row", "lats upper-back"],
    ["Unilateral Machine Row", "lats upper-back"],
    ["Machine Preacher Curl", "biceps"],
    ["Pull Ups", "lats"],
    ["Hack Squat", "quads"],
    ["Leg Extension", "quads"],
    ["Seated Leg Curl", "hamstrings"],
    ["45 Extension", "lower-back"],
    ["Standing Calf Raises", "calves"],
    ["Leg Press", "quads"],
    ["Romanian Deadlift", "hamstrings"],
    ["Bulgarian Split Squats", "quads glutes"],
    ["Machine Adduction", "adductors"],
    ["T Bar Row", "lats upper-back"],
    // A particular name inside a general one.
    ["Lat Raises", "side-delts"],
    ["Lateral Pulldown", "lats"],
    ["Lat Pushdown", "lats"],
    ["Straight-Arm Pushdown", "lats"],
    ["Seated Chest Press", "chest"],
    ["Seated Dumbbell Press", "front-delts"],
    ["Seated Calf Press", "calves"],
    ["Leg Press Calf Raise", "calves"],
    ["Cable Kickback", "glutes"],
    ["Cable Tricep Kickback", "triceps"],
    ["Reverse Pec Deck", "rear-delts"],
    ["Pec Deck", "chest"],
    ["Reverse Crunch", "abs"],
    ["Side Plank", "obliques"],
    ["Side Lying Leg Raise", "abductors"],
    ["Hanging Leg Raise", "abs"],
    ["Reverse Wrist Curl", "forearms"],
    ["Close Grip Bench Press", "triceps chest"],
    ["Bench Press (Close Grip)", "triceps chest"],
    ["Bench Dips", "triceps"],
    ["Chest Supported Row", "lats upper-back"],
    ["Incline Hammer Curl", "biceps forearms"],
    ["Upright Row", "side-delts traps"],
    ["Single Leg RDL", "hamstrings"],
    ["Leg Lift", "abs"],
    ["Trap Bar Deadlift", "quads glutes"],
    ["Trap Bar Shrug", "traps"],
    ["Dead Bug", "abs"],
    ["Deadlift", "hamstrings glutes lower-back"],
    // Hammer Strength is a maker, and ISO-Lateral its machines.
    ["Hammer Strength Incline", "chest"],
    ["Hammer Curls", "biceps forearms"],
    ["Iso-Lateral Chest Press", "chest"],
    ["ISO Lateral High Row", "lats upper-back"],
    // As typed.
    ["leg extention", "quads"],
    ["CALVE RAISES", "calves"],
    ["Farmer's Walk", "forearms"],
    ["pull-ups", "lats"],
    ["Lateral Raise (Dumbbell)", "side-delts"],
    ["OHP", "front-delts"],
    ["DB flyes", "chest"],
    // Names whose last word alone would say something else.
    ["Copenhagen Plank", "adductors"],
    ["Suitcase Carry", "obliques"],
    ["Overhead Carry", "front-delts"],
    ["Jefferson Curl", "lower-back hamstrings"],
    ["Reverse Nordic", "quads"],
    ["GHD Raise", "hamstrings"],
    ["Bird Dog", "lower-back"],
    ["Turkish Get-Up", "abs front-delts"],
    ["Bear Crawl", "abs"],
    ["Hanging Knee Hip Raise", "abs"],
    ["Ab Fallout", "abs"],
    ["Jackknife", "abs"],
    ["Ball Slams", "abs"],
    ["Landmine 180", "obliques"],
    ["Rotary Torso Machine", "obliques"],
    ["L-Sit Pull-Ups", "lats"],
    ["L-Sit", "abs"],
    ["Box Jump", "quads glutes"],
    ["Jump Squat", "quads glutes"],
    ["Lateral Hops", undefined],
    ["Tyre Flip", "glutes hamstrings"],
    ["Sled Pull", "quads"],
    ["Wall Ball", "quads glutes"],
    ["Clean and Press", "front-delts"],
    ["Power Clean", "glutes hamstrings"],
    ["Kettlebell Halo", "front-delts"],
    ["Handstand Hold", "front-delts"],
    ["Tuck Planche", "front-delts"],
    ["Front Lever", "lats"],
    ["Scapular Pull-Up", "upper-back"],
    ["Y Raise", "side-delts rear-delts"],
    ["W Raises", "rear-delts"],
    ["Pec Deck (Reverse)", "rear-delts"],
    ["Cable Fly Reverse Grip", "chest"],
    ["Narrow Grip Bench Press", "triceps chest"],
    ["Log Press", "front-delts"],
    ["DB Skulls", "triceps"],
    ["Wrist Pronation", "forearms"],
    ["Reverse Hyper", "glutes hamstrings"],
    ["Kettlebell Swings", "glutes hamstrings"],
    ["External Rotation", "rear-delts"],
    ["Cable Rotation", "obliques"],
    ["Bridging", "glutes"],
    ["Push Jerk", "front-delts"],
    ["Dumbbell Pullover", "lats"],
    // Only the last word to go by.
    ["Upper Back Row", "upper-back"],
    ["Smith Machine Press", "chest"],
    ["Dumbbell Raises", "side-delts"],
    ["Plate Raise", "front-delts"],
    ["Strict Press", "front-delts"],
    ["Arnie Press", "front-delts"],
    ["Rear Pec Deck", "rear-delts"],
    ["Delt Fly", "rear-delts"],
    ["Side Delt Fly", "side-delts"],
    ["Ham Raise", "hamstrings"],
    ["Hip Press", "glutes"],
    ["21s", "biceps"],
    ["Peck Deck", "chest"],
    ["Latpull", "lats"],
    ["Roman Chair", "lower-back"],
    ["Roman Chair Sit Up", "abs"],
    ["Twists", "obliques"],
    ["Trap Machine", "traps"],
    ["Hamstring Machine", "hamstrings"],
    ["Lower Back Machine", "lower-back"],
    // Shorthand and joined words.
    ["OH Press", "front-delts"],
    ["OH Tricep Ext", "triceps"],
    ["Rev Fly", "rear-delts"],
    ["Rev Curl", "forearms"],
    ["Leg Ext", "quads"],
    ["Tri Pushdown", "triceps"],
    ["Sumo DL", "glutes hamstrings"],
    ["CGBP", "triceps chest"],
    ["Mil Press", "front-delts"],
    ["BTN Press", "front-delts"],
    ["T2B", "abs"],
    ["Hammy Curl", "hamstrings"],
    ["Benchpress", "chest"],
    ["Legpress", "quads"],
    ["Hammercurls", "biceps forearms"],
    ["Calfraises", "calves"],
    ["RFESS", "quads glutes"],
    // A kickback for each of three muscles.
    ["Machine Kickback", "hamstrings"],
    ["Leg Kickback Machine", "hamstrings"],
    ["Glute Kickback (Machine)", "glutes"],
    ["Smith Machine Kickback", "glutes"],
    ["Machine Tricep Kickback", "triceps"],
    ["Dumbbell Kickback", "triceps"],
    // A shrug done leaning over, and one done standing.
    ["Kelso Shrug", "traps upper-back"],
    ["Incline Dumbbell Shrugs", "traps upper-back"],
    ["Barbell Shrugs", "traps"],
    // The trap bar in any order, and what else is done with it.
    ["Trapbar Deadlift", "quads glutes"],
    ["Deadlift (Trap Bar)", "quads glutes"],
    ["Deadlift Hexbar", "quads glutes"],
    ["Hex Bar", "quads glutes"],
    ["Hex Deads", "quads glutes"],
    ["Trap Bar Row", "lats upper-back"],
    ["Trap Bar Shoulder Press", "front-delts"],
    ["Trap Bar Carry", "forearms"],
    ["Deficit Deads", "hamstrings glutes lower-back"],
    ["Curl-Up", "abs"],
    ["Donkey Raise", "calves"],
    ["Rear Leg Raise", "glutes"],
    ["Slider Curls", "hamstrings"],
    ["Swiss Ball Curl", "hamstrings"],
    ["Powell Raise", "rear-delts"],
    ["Shoulder Machine", "front-delts"],
    ["PJR Pullover", "triceps"],
    ["Pronated Cable Curl", "forearms"],
    ["Barbell Curl (Reverse)", "forearms"],
    ["Y Press", "front-delts"],
    ["Cable Shoulder Extension", "lats"],
    ["Shoulder Fly", "side-delts"],
    ["Rear Shoulder Fly", "rear-delts"],
    ["Shoulder Pres", "front-delts"],
    ["Trap 3 Raise", "upper-back"],
    ["Lower Trap Raise", "upper-back"],
    ["Glute Biased Back Extension", "glutes"],
    ["Back Extension (Glutes)", "glutes"],
    ["Hip Sled", "quads"],
    ["Katanas", "triceps"],
    ["Skullovers", "triceps"],
    ["Candlestick", "abs"],
    ["Frontal Raise", "front-delts"],
    ["Cable Frenchies", "triceps"],
    ["Hip Hinge", "hamstrings"],
    ["Step-Down", "quads glutes"],
    ["Lateral Step-Down", "quads glutes"],
    ["Human Flag", "obliques lats"],
    ["Climbing Rope", "lats"],
    ["Swimmers", "lower-back"],
    ["JM Bench Press", "triceps"],
    ["Rope Climbing", "lats"],
    ["Hanging High Knees", "abs"],
    ["Swimmer Raise", "lower-back"],
    ["Cable Butt Kickback", "glutes"],
    ["Kettlebell Carry", "forearms"],
    ["Overhead Kettlebell Carry", "front-delts"],
    ["Suitcase Carry", "obliques"],
    // A word that means nothing, or another muscle, in most names it is in.
    ["Shin Box Squat", "quads"],
    ["Calf Raise With Dorsiflexion", "calves"],
    ["Downward Dog Push Up", "chest"],
    ["Frenchies Pull Up", "lats"],
    ["Frontal Plane Lateral Raise", "side-delts"],
    ["Russian Kettlebell Swing", "glutes hamstrings"],
    ["Russian Split Squat", "quads glutes"],
    ["Russian Leg Curl", "hamstrings"],
    ["Russian Twist", "obliques"],
    ["Stretch-Position Curl", "biceps"],
    ["Cable Fly Stretch Partials", "chest"],
    ["Band Stretch Pull-Apart", "rear-delts"],
    ["Stretch Lunges", "quads glutes"],
    ["Deficit Stretch RDL", "hamstrings"],
    ["Stretch Push Up", "chest"],
    ["Stretch Skullcrushers", "triceps"],
    ["Cable Curl (Stretch)", "biceps"],
    ["Bayesian Curl, Deep Stretch", "biceps"],
    ["Deep Stretch Chin Ups", "lats"],
    ["Stretch Hip Thrust", "glutes"],
    ["Stretch Glute Bridge", "glutes"],
    ["Stretch Shrug", "traps"],
    ["Stretch Good Morning", "hamstrings"],
    ["Stretch Kickback", "triceps"],
    ["Deep Stretch Pec Deck", "chest"],
    ["Deep Stretch Tricep Pushdown", "triceps"],
    ["Stretch Face Pull", "rear-delts"],
    ["Stretch Sit Up", "abs"],
    ["Long Walking Lunges", "quads glutes"],
    ["Treadmill Walking Lunges", "quads glutes"],
    ["Hiking Step-Up", "quads glutes"],
    ["High Knees Raise", "abs"],
    ["Hip Circle Glute Bridge", "glutes"],
    ["One-Arm Swing", "glutes hamstrings"],
    ["Kipping Swing Pull-Up", "lats"],
    ["Swing Curl", "biceps"],
    ["KB Pendulum", "glutes hamstrings"],
    ["Lying Knee Curl", "hamstrings"],
    ["Stairmaster Kickbacks", "glutes"],
    ["20kg Plate Hold", "forearms"],
    ["Squat Plate Hold", "quads"],
    ["Plate Hold Lunge", "quads glutes"],
    ["45 Extension Plate Hold", "lower-back"],
    ["Front Plate Raise Hold", "front-delts"],
    ["Overhead Plate Hold", "front-delts"],
    ["Overhead KB Hold", "front-delts"],
    ["Overhead Squat Hold", "quads"],
    ["Overhead Lunge Walk", "quads glutes"],
    ["Rowing", "lats upper-back"],
    ["Warm Up Rows", "lats upper-back"],
    ["Row 3 Sec Pause", "lats upper-back"],
  ])("%s: %s", (name, expected) => {
    expect(main(name)).toBe(expected);
  });

  // The whole answer, as a half set for what helps moves a figure too.
  it.each([
    ["Leg Press", "Works quads. Glutes and inner thigh help."],
    ["Smith SLDL", "Works hamstrings. Glutes, lower back and inner thigh help."],
    ["Deadlift", "Works hamstrings, glutes and lower back. Quads, inner thigh, traps and forearms help."],
    ["Rack Pull", "Works hamstrings, glutes and lower back. Traps and forearms help."],
    ["Calf Press", "Works calves."],
    ["Pec Deck Fly", "Works chest. Front shoulder helps."],
    ["Incline Press (Smith)", "Works chest. Front shoulder and triceps help."],
    ["Unilateral Reverse Fly", "Works rear shoulder. Upper back helps."],
    ["Kelso Shrug", "Works traps and upper back."],
    ["Upper Back Row", "Works upper back. Traps, rear shoulder, lats and biceps help."],
    ["Close Grip Lat Pulldown", "Works lats. Biceps and upper back help."],
    ["Cable Lat Prayers", "Works lats."],
    ["Unilateral Toosa Curl", "Works biceps. Forearms help."],
    ["New Machine Preacher Curl", "Works biceps. Forearms help."],
    ["TNF Reverse Curl", "Works forearms. Biceps help."],
    ["Farmer's Walk", "Works forearms. Traps help."],
    ["Catboy Curls", "Works forearms."],
    ["Cuffed Tricep Extension", "Works triceps."],
    ["JM Press", "Works triceps. Chest and front shoulder help."],
  ])("%s: %s", (name, said) => {
    expect(worksText(guessMuscles(name)!)).toBe(said);
  });

  it.each([
    // A letter wrong, one missing, one too many, two swapped, one held down.
    ["Leg Extansion", "Leg Extension"],
    ["Lying Hamstrng Curl", "Lying Hamstring Curl"],
    ["Overrhead Press", "Overhead Press"],
    ["Lying Hamstirng Curl", "Lying Hamstring Curl"],
    ["Pulll Ups", "Pull Ups"],
    ["Sholder Press", "Shoulder Press"],
    ["Revese Fly", "Reverse Fly"],
    ["Cruches", "Crunches"],
    ["Hip Thrsuts", "Hip Thrusts"],
  ])("reads %s as %s", (typed, meant) => {
    expect(guessMuscles(typed)).toEqual(guessMuscles(meant));
    expect(guessMuscles(meant)).not.toBeNull();
  });

  it("leaves a word alone that is only near another", () => {
    // "chins", "hammer" and "abductor", each a letter away.
    expect(main("Bench Press With Chains")).toBe("chest");
    expect(main("Jammer Press")).toBe("front-delts");
    expect(main("Hip Adductor")).toBe("adductors");
    expect(main("Hip Abductor")).toBe("abductors");
  });

  it("says nothing for a name it does not know, rather than guess", () => {
    expect(guessMuscles("Burpees")).toBeNull();
    expect(guessMuscles("Machine 4")).toBeNull();
    // Two exercises go by it, one for the upper back and one for the lower.
    expect(guessMuscles("Prone Swimmers")).toBeNull();
    // At the chest or across the shoulders it is hardly the grip's work, as a carry in the hands is.
    for (const name of ["Front Rack Carry", "Sandbag Carry", "Atlas Stone Carry", "Yoke Carry"]) expect(guessMuscles(name)).toBeNull();
    expect(guessMuscles("")).toBeNull();
  });

  // A lift held in its stretch or the stretch itself, and the rowing machine or a first light set.
  it.each(["Calf Raise (Stretch)", "Cable Fly Stretch", "Hip Thrust Stretch", "Pec Deck (Stretch)", "Squat Rack Chest Stretch", "Warm Up Row", "Row Warm-Up"])("asks about %s, which could be two things", (name) => {
    expect(guessMuscles(name)).toBeNull();
  });

  it.each(["Neck Curl", "Neck Side Bend", "Tibialis Raise", "Hip Flexor Raise", "Calf Stretch", "Foam Rolling Quads", "Internal Cable Rotation", "Incline Walk", "Treadmill Incline Walk", "Stairmaster", "Rowing Machine", "Run", "Walking", "Sprints", "Hike", "Bike", "Rower", "Ski Erg", "Boxing", "Yoga", "Warm-Up", "Cardio", "Shin Raises", "Shins", "Dorsiflexion Machine", "Incline Hiking", "Arc Trainer", "Recumbent Bike", "Upright Bike", "Airdyne", "Stepmill", "SkiErg Intervals", "Jacob's Ladder", "Vertical Climber", "VersaClimber", "HIIT Session", "Dynamic Warm-Up", "General Warm Up", "Cat-Cow", "Child's Pose", "Downward Dog", "Pigeon Pose",
    "Hamstring Stretch", "Thread the Needle", "Seated Forward Fold", "Jumping Jacks", "High Knees", "Arm Circles", "Hip Circles", "Brisk Walk", "Outdoor Run", "Run 5k", "30 min Walk", "Cool-Down", "Shadow Boxing", "Spin Class", "HIIT", "HIIT Bike", "Shadowboxing", "Rowing Erg", "Erg Row", "Rowing Intervals", "Sprint Intervals", "Warm-Up Jog", "Concept 2 Rower", "Zone 2 Bike", "2.5 km Run", "Butt Kicks", "Arm Swings", "Standing Leg Swings", "Hip Swings", "Wrist Circles", "Thoracic Rotations", "Thoracic Extension", "Warrior Pose", "Lunge Stretch", "Squat Stretch", "Hanging Stretch", "Push Up Stretch", "Back Extension Stretch", "Straight Leg Raise Stretch", "Hanging Lat Stretch", "Lunge Stretch Hold", "Deep Squat Stretch 2 Min", "Wrist Extension Stretch", "Thoracic Extension Stretch", "Shoulder Dislocates", "Sun Salutation", "Yoga Flow", "Walk 10k Steps", "Knee Hugs", "Stairs", "Stair Climb", "Stair Machine", "Stair Stepper", "Stepper", "Bike Ride", "Row Erg", "Erg Rows", "Row Sprints", "Cardio Row", "HIIT Row", "Row Cardio 20 Min", "2k Row", "2,000m Row", "2.5k Row", "500 m Row", "5x500m Row", "Row 30 Sec", "Rowing 20 Min"])("knows %s works nothing on the map", (name) => {
    expect(guessMuscles(name)).toEqual({ main: [], also: [] });
  });

  it("keeps a lift that only shares a word with cardio", () => {
    expect(main("Incline Bench")).toBe("chest");
    expect(main("Walking Lunges")).toBe("quads glutes");
    expect(main("Farmer's Walk")).toBe("forearms");
    expect(main("Box Jumps")).toBe("quads glutes");
    expect(main("Bike Crunch")).toBe("abs");
    expect(main("Air Bike Crunch")).toBe("abs");
    expect(main("HIIT Squats")).toBe("quads");
    expect(main("Overhead Walk")).toBe("front-delts");
    expect(main("Upright Row")).toBe("side-delts traps");
    expect(main("Bird Dog")).toBe("lower-back");
    // It lifts the hip, and is no walk.
    expect(guessMuscles("Hip Hiking")).toBeNull();
  });

  it("answers at once, however a name repeats itself", () => {
    // A word that two parts of a rule can both claim doubles the work with every repeat.
    for (const words of ["row erg ", "bike erg ", "erg rows ", "warm up ", "walk 10 min ", "stretch curl "]) {
      const start = Date.now();
      guessMuscles(`${words.repeat(25)}zz`);
      expect(Date.now() - start).toBeLessThan(500);
    }
  });

  it("knows behind the neck is not a neck lift", () => {
    expect(main("Behind the Neck Press")).toBe("front-delts");
    expect(main("Behind the Neck Machine Pulldown")).toBe("lats");
  });

  it("never has one muscle as both the point and the help", () => {
    for (const name of ["Bench Press", "Deadlift", "Sumo Deadlift", "Dips", "Clean and Press", "Muscle Up", "Thruster", "Squat", "Row", "Face Pull"]) {
      const { main: point, also } = guessMuscles(name)!;
      expect(point.filter((m) => also.includes(m))).toEqual([]);
      for (const m of [...point, ...also]) expect(MUSCLES).toContain(m);
    }
  });

  it("takes the user’s own answer over the guess, for that exercise alone", () => {
    const own = [{ exercise_name: "Bench Press", main: ["triceps" as const], also: [] }];
    expect(musclesOf("Bench Press", own)?.main).toEqual(["triceps"]);
    expect(musclesOf("Incline Dumbbell Press", own)?.main).toEqual(["chest"]);
  });
});

describe("the words for it", () => {
  it("says what it works and what helps", () => {
    expect(worksText({ main: ["chest"], also: ["front-delts", "triceps"] })).toBe("Works chest. Front shoulder and triceps help.");
    expect(worksText({ main: ["chest", "triceps"], also: ["front-delts"] })).toBe("Works chest and triceps. Front shoulder helps.");
    expect(worksText({ main: ["lats"], also: ["chest", "biceps", "abs"] })).toBe("Works lats. Chest, biceps and abs help.");
    expect(worksText({ main: ["chest"], also: ["triceps"] })).toBe("Works chest. Triceps help.");
    expect(worksText({ main: ["quads"], also: [] })).toBe("Works quads.");
    expect(worksText({ main: [], also: ["forearms"] })).toBe("Forearms help.");
    expect(worksText({ main: [], also: [] })).toBe("");
  });

  it("has a name for every muscle", () => {
    expect(Object.keys(MUSCLE_NAMES).sort()).toEqual([...MUSCLES].sort());
  });

  it("writes halves as halves", () => {
    expect([0, 0.5, 1, 9.5, 12, 9.2, 9.3, 9.75].map(halves)).toEqual(["0", "½", "1", "9½", "12", "9", "9½", "10"]);
    // A little is not none, and one set in four weeks is not half a set a week.
    expect([0.125, 0.25, 0.49].map(halves)).toEqual(["<½", "<½", "<½"]);
  });

  it("rounds the parts of a total so that what is shown of them adds up to it", () => {
    // 10½ in all, though each 2¼ alone would show as 2½.
    expect(halvesOf(10.5, [3, 3, 2.25, 2.25])).toEqual(["3", "3", "2½", "2"]);
    expect(halvesOf(20 / 3, [10 / 3, 7 / 3, 1])).toEqual(["3½", "2", "1"]);
    expect(halvesOf(5, [4, 1])).toEqual(["4", "1"]);
    // A little is still not none, whether the total shows as nearly nothing too or not.
    expect(halvesOf(0.25, [0.125, 0.125])).toEqual(["<½", "<½"]);
    expect(halvesOf(2.375, [2.25, 0.125])).toEqual(["2½", "<½"]);
    expect(halvesOf(0, [])).toEqual([]);
  });

  it("adds up whatever was logged, over any number of weeks and days off", () => {
    const shown = (text: string) => (text === "<½" ? 0 : Number(text.replace("½", ".5")));
    for (let i = 0; i < 400; i++) {
      // Whole or half sets, shared over 1 to 4 weeks less some days off.
      const parts = Array.from({ length: 1 + (i % 6) }, (_, j) => ((1 + ((i * 7 + j * 5) % 23)) / 2 / (7 + ((i * 3) % 22))) * 7);
      const total = parts.reduce((a, b) => a + b, 0);
      const said = halvesOf(total, parts);
      expect([i, said.reduce((a, b) => a + shown(b), 0)]).toEqual([i, shown(halves(total))]);
      said.forEach((text, j) => expect(Math.abs(shown(text) - parts[j]!)).toBeLessThan(0.5));
    }
  });

  it("says set or sets by the figure it shows, not the one behind it", () => {
    expect([0, 0.25, 0.5, 1, 1.125, 1.5, 2].map((n) => `${halves(n)} ${setWord(n)}`)).toEqual(["0 sets", "<½ set", "½ set", "1 set", "1 set", "1½ sets", "2 sets"]);
    // A lift's part is rounded with the others, so it is known only by what it shows.
    expect(["<½", "½", "1", "1½", "2"].map(setWord)).toEqual(["set", "set", "set", "sets", "sets"]);
  });
});

describe("adding up the sets", () => {
  const day = (date: string, exercise_name: string, sets: number) => ({ date, exercise_name, sets });

  it("counts a set whole for what the lift is for and half for what helps", () => {
    const { sets, lifts } = muscleTotals([day("2026-12-23", "Bench Press", 3)], [], "2026-12-18", TODAY);
    expect(sets.chest).toBe(3);
    expect(sets.triceps).toBe(1.5);
    expect(sets["front-delts"]).toBe(1.5);
    expect(sets.lats).toBe(0);
    expect(lifts.triceps).toEqual([{ name: "Bench Press", sets: 3, main: false }]);
  });

  it("puts a lift’s days together, and its parts add up to the total", () => {
    const { sets, lifts } = muscleTotals(
      [day("2026-12-19", "Bench Press", 3), day("2026-12-23", "Bench Press", 4), day("2026-12-23", "V Bar Tricep Extension", 5)],
      [],
      "2026-12-18",
      TODAY,
    );
    expect(lifts.triceps).toEqual([
      { name: "V Bar Tricep Extension", sets: 5, main: true },
      { name: "Bench Press", sets: 7, main: false },
    ]);
    expect(lifts.triceps.reduce((n, l) => n + counted(l), 0)).toBe(sets.triceps);
    expect(sets.triceps).toBe(8.5);
  });

  it("leaves out the days either side of the span", () => {
    const days = [day("2026-12-17", "Bench Press", 9), day("2026-12-18", "Bench Press", 1), day(TODAY, "Bench Press", 2), day("2026-12-25", "Bench Press", 9)];
    expect(muscleTotals(days, [], "2026-12-18", TODAY).sets.chest).toBe(3);
  });

  it("names every lift that counts for nothing, whoever said so", () => {
    const own = [
      { exercise_name: "Bench Press", main: [], also: [] },
      // From a restored file, and not a muscle here.
      { exercise_name: "Box Work", main: ["wing" as never], also: [] },
    ];
    const days = ["Neck Curl", "Burpees", "Bench Press", "Box Work", "Lat Pulldown"].map((name) => day(TODAY, name, 2));
    const { sets, unplaced } = muscleTotals(days, own, TODAY, TODAY);
    expect(unplaced).toEqual(["Bench Press", "Box Work", "Burpees", "Neck Curl"]);
    expect([sets.lats, sets.chest]).toEqual([2, 0]);
  });

  it("knows sets were logged, even those that work nothing here", () => {
    const neck = [day(TODAY, "Neck Curl", 2)];
    expect(muscleTotals(neck, [], TODAY, TODAY).logged).toBe(true);
    expect(muscleTotals(neck, [], "2026-12-01", "2026-12-23").logged).toBe(false);
  });

  it("ignores a muscle it does not have, as a restored file could name one", () => {
    const own = [{ exercise_name: "Bench Press", main: ["wing" as never, "chest" as const], also: [] }];
    const { sets } = muscleTotals([day(TODAY, "Bench Press", 3)], own, TODAY, TODAY);
    expect(sets.chest).toBe(3);
    expect(Object.keys(sets)).toHaveLength(MUSCLES.length);
    expect(worksText(own[0]!)).toBe("Works chest.");
  });
});

describe("one muscle over the weeks", () => {
  const day = (date: string, exercise_name: string, sets: number) => ({ date, exercise_name, sets });

  it("adds up 7 days at a time, the last of them today", () => {
    const days = [
      day(TODAY, "Bench Press", 3),
      day("2026-12-18", "V Bar Tricep Extension", 2),
      day("2026-12-17", "Bench Press", 4),
      day("2026-12-11", "Bench Press", 2),
      day("2026-12-03", "Bench Press", 9),
    ];
    // 4 to 10 December, 11 to 17, 18 to 24. Bench only helps.
    expect(weeklySets(days, [], "triceps", TODAY, 3)).toEqual([0, 3, 3.5]);
  });

  it("agrees with the figure for the last 7 days", () => {
    const days = [day("2026-12-18", "Bench Press", 4), day("2026-12-17", "Bench Press", 9)];
    expect(weeklySets(days, [], "chest", TODAY, 12).at(-1)).toBe(muscleFigures({ first: "2026-01-01", days }, [], [], TODAY, 1).perWeek.chest);
  });

  it("knows when each lift that works a muscle was last done, the latest first", () => {
    const days = [
      day("2026-10-05", "Barbell Shrugs", 3),
      day("2026-11-20", "Barbell Shrugs", 3),
      day("2026-12-01", "Deadlift", 3),
      day("2026-12-10", "Bench Press", 3),
    ];
    expect(lastWorked(days, [], "traps", TODAY)).toEqual([
      { name: "Deadlift", date: "2026-12-01" },
      { name: "Barbell Shrugs", date: "2026-11-20" },
    ]);
    // The user's own answer comes before the guess here too.
    const own = [{ exercise_name: "Barbell Shrugs", main: ["upper-back" as const], also: [] }];
    expect(lastWorked(days, own, "traps", TODAY).map((l) => l.name)).toEqual(["Deadlift"]);
    expect(lastWorked(days, own, "upper-back", TODAY)).toEqual([{ name: "Barbell Shrugs", date: "2026-11-20" }]);
  });

  it("finds the last day that worked something, and what", () => {
    const days = [day("2026-12-08", "Lat Pulldown", 3), day("2026-12-15", "Bench Press", 3), day("2026-12-15", "Leg Press", 3), day("2026-12-16", "Neck Curl", 3), day("2026-12-25", "Pull Ups", 3)];
    expect(lastDay(days, [], TODAY)).toEqual({ date: "2026-12-15", muscles: ["chest", "front-delts", "triceps", "glutes", "quads", "adductors"] });
    // By the user's own answers, too.
    const own = [{ exercise_name: "Neck Curl", main: ["traps" as const], also: [] }];
    expect(lastDay(days, own, TODAY)).toEqual({ date: "2026-12-16", muscles: ["traps"] });
    expect(lastDay([day("2026-12-16", "Neck Curl", 3)], [], TODAY)).toBeNull();
    expect(lastDay([], [], TODAY)).toBeNull();
  });

  it("leaves out a day still to come, as every figure does", () => {
    const days = [day("2026-12-20", "Dumbbell Curl", 3), day("2026-12-25", "Dumbbell Curl", 3), day("2026-12-25", "Preacher Curl", 3)];
    expect(lastWorked(days, [], "biceps", TODAY)).toEqual([{ name: "Dumbbell Curl", date: "2026-12-20" }]);
  });
});

describe("how many weeks there are to average", () => {
  it.each([
    [null, 0],
    ["2026-12-24", 0],
    ["2026-12-19", 0],
    // 18 to 24 December is a whole week.
    ["2026-12-18", 1],
    ["2026-12-12", 1],
    ["2026-12-11", 2],
    ["2026-12-04", 3],
    ["2026-11-28", 3],
    ["2026-11-27", 4],
    ["2024-01-01", 4],
    // Logged before flying west.
    ["2026-12-27", 0],
  ])("since %s: %i", (first, weeks) => {
    expect(wholeWeeks(first, TODAY)).toBe(weeks);
  });
});

describe("the map over a week and over more", () => {
  const lift = (date: string, exercise_name: string, sets: number) => ({ date, exercise_name, sets });
  const bench = (date: string, sets: number) => lift(date, "Bench Press", sets);
  // Four a week in each of the four weeks before, ten in the last 7 days.
  const counts: SetCounts = {
    first: "2026-01-05",
    days: [bench("2026-11-20", 4), bench("2026-11-27", 4), bench("2026-12-04", 4), bench("2026-12-11", 4), bench("2026-12-23", 10)],
  };

  it("is the last 7 days as they are, beside the four weeks before them", () => {
    const map = muscleFigures(counts, [], [], TODAY, 1);
    expect(map.perWeek.chest).toBe(10);
    expect(map.usual?.chest).toBe(4);
    expect(map.lifts.chest).toEqual([{ name: "Bench Press", sets: 10, main: true }]);
  });

  it("is an average week of the last four, or of as many as asked for", () => {
    const map = muscleFigures(counts, [], [], TODAY, 4);
    // 27 November to 24 December holds 4 + 4 + 4 + 10.
    expect(map.sets.chest).toBe(22);
    expect(map.perWeek.chest).toBe(5.5);
    expect(map.usual).toBeNull();
    // 11 to 24 December: 4 + 10.
    expect(muscleFigures(counts, [], [], TODAY, 2)).toMatchObject({ sets: { chest: 14 }, perWeek: { chest: 7 } });
  });

  it("gives each lift its part of that average week, so they add up to it", () => {
    const days = [...counts.days, lift("2026-12-22", "V Bar Tricep Extension", 6), lift("2026-12-01", "Dips", 3)];
    const { lifts, perWeek, sets } = muscleFigures({ ...counts, days }, [], [], TODAY, 4);
    expect(lifts.triceps).toEqual([
      { name: "Bench Press", sets: 5.5, main: false },
      { name: "V Bar Tricep Extension", sets: 1.5, main: true },
      { name: "Dips", sets: 0.75, main: true },
    ]);
    expect(lifts.triceps.reduce((n, l) => n + counted(l), 0)).toBe(perWeek.triceps);
    expect(sets.triceps).toBe(20);
  });

  it("leaves days off with nothing logged out of the average, and keeps one that was trained on", () => {
    // 1 to 14 December off, but bench was logged on the 4th and the 11th: 12 empty days of 28.
    const off = [{ start_date: "2026-12-01", end_date: "2026-12-14" }];
    expect(muscleFigures(counts, [], off, TODAY, 4).perWeek.chest).toBeCloseTo(22 / (16 / 7));
    expect([muscleFigures(counts, [], off, TODAY, 4).days, muscleFigures(counts, [], [], TODAY, 4).days]).toEqual([16, 28]);
    // Before them: 20 November to 17 December, the same 12 days empty.
    expect(muscleFigures(counts, [], off, TODAY, 1).usual?.chest).toBeCloseTo(16 / (16 / 7));
  });

  it("calls a day or two between long spells off a week, not a third of one", () => {
    const off = [{ start_date: "2026-11-20", end_date: "2026-12-21" }];
    const map = muscleFigures({ first: "2026-01-05", days: [bench("2026-12-23", 6)] }, [], off, TODAY, 4);
    expect(map.perWeek.chest).toBe(6);
    expect(map.lifts.chest).toEqual([{ name: "Bench Press", sets: 6, main: true }]);
  });

  // 8 days hold two of a lift done weekly, which is not two a week.
  it("says the same of a steady week however long it has been going", () => {
    for (let age = 1; age <= 60; age++) {
      const first = shiftISO(TODAY, -age);
      const days = Array.from({ length: 12 }, (_, i) => shiftISO(first, i * 7)).filter((d) => d <= TODAY).map((d) => bench(d, 9));
      const usual = muscleFigures({ first, days }, [], [], TODAY, 1).usual;
      expect([age, usual && usual.chest]).toEqual([age, age < 20 ? null : 9]);
      const whole = wholeWeeks(first, TODAY);
      if (whole > 1) expect([age, muscleFigures({ first, days }, [], [], TODAY, whole).perWeek.chest]).toEqual([age, 9]);
    }
  });

  it("has no usual with under two weeks behind it", () => {
    const since = (first: string) => muscleFigures({ first, days: [bench(first, 3), bench(TODAY, 3)] }, [], [], TODAY, 1).usual;
    expect(since("2026-12-05")).toBeNull();
    expect(since("2026-12-04")?.chest).toBe(1.5);
    expect(since("2026-12-20")).toBeNull();
  });

  it("has nothing to show for an account with no sets", () => {
    const map = muscleFigures({ first: null, days: [] }, [], [], TODAY, 1);
    expect(Object.values(map.perWeek).every((n) => n === 0)).toBe(true);
    expect(map.unplaced).toEqual([]);
  });
});
