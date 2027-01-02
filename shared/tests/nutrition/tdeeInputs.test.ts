import { describe, it, expect } from "vitest";
import { mifflinStJeor, trendWeightChange, tdeeFromLog, wholeDays } from "../../src/domain/nutrition/tdeeInputs";
import { shiftISO } from "../../src/domain/date";

const START = "2026-09-01";
const day = (n: number) => shiftISO(START, n);

describe("mifflinStJeor", () => {
  it("matches a hand calculation", () => {
    // 10*80 + 6.25*180 - 5*30 + 5 = 1780, x 1.55 = 2759
    expect(mifflinStJeor({ weightKg: 80, heightCm: 180, age: 30, sex: "male", activity: "moderate" })).toBe(2759);
  });

  it("applies the female constant", () => {
    // 10*60 + 6.25*165 - 5*30 - 161 = 1320.25, x 1.2 = 1584.3
    expect(mifflinStJeor({ weightKg: 60, heightCm: 165, age: 30, sex: "female", activity: "sedentary" })).toBe(1584);
  });
});

describe("trendWeightChange", () => {
  it("is null with fewer than seven weigh-ins", () => {
    const six = [0, 1, 2, 3, 4, 5].map((n) => ({ date: day(n), weight_kg: 80 }));
    expect(trendWeightChange(six, START, 28)).toBeNull();
  });

  // Ten days in a row, losing a kilo: over four weeks that made three, and 700 kcal too many.
  it("is null until the weigh-ins cover two weeks", () => {
    const run = (days: number) => Array.from({ length: days }, (_, n) => ({ date: day(n), weight_kg: 80 - 0.1 * n }));
    expect(trendWeightChange(run(13), START, 28)).toBeNull();
    expect(trendWeightChange(run(14).reverse(), START, 28)).toBeCloseTo(-2.8);
  });

  // The weight chart fits over POSITION; this must fit over DAYS, or a gap between weigh-ins skews the slope.
  it("fits kg per day, not per weigh-in, across a gap", () => {
    // Six daily weigh-ins losing 0.1 kg/day, then one three weeks later on the same line.
    const ws = [0, 1, 2, 3, 4, 5, 26].map((n) => ({ date: day(n), weight_kg: 80 - 0.1 * n }));
    expect(trendWeightChange(ws, START, 28)).toBeCloseTo(-2.8);
  });
});

describe("wholeDays", () => {
  const days = (...kcal: number[]) => kcal.map((calories, n) => ({ date: day(n), calories }));

  it("adds a day's entries up before judging it", () => {
    const meals = [600, 900, 700].map((calories) => ({ date: day(5), calories }));
    expect(wholeDays([...days(2000, 2100, 2200), ...meals])).toEqual({ kcal: [2000, 2100, 2200, 2200], short: 0 });
  });

  it("counts a light day, down to half the usual one", () => {
    expect(wholeDays(days(2000, 2000, 2000, 1000))).toEqual({ kcal: [1000, 2000, 2000, 2000], short: 0 });
    expect(wholeDays(days(2000, 2000, 2000, 999))).toEqual({ kcal: [2000, 2000, 2000], short: 1 });
  });

  it("has something to go by from the first days, and with none", () => {
    expect(wholeDays(days(450, 2600))).toEqual({ kcal: [2600], short: 1 });
    expect(wholeDays(days(450))).toEqual({ kcal: [450], short: 0 });
    expect(wholeDays([])).toEqual({ kcal: [], short: 0 });
    expect(wholeDays(days(0, 0))).toEqual({ kcal: [0, 0], short: 0 });
  });
});

describe("tdeeFromLog", () => {
  const flat = Array.from({ length: 28 }, (_, n) => ({ date: day(n), weight_kg: 80 }));

  // The trap: dividing by every day in the window, not the days with food, gives 1000 here.
  it("divides intake by days with food, not by the window", () => {
    const entries = Array.from({ length: 14 }, (_, k) => ({ date: day(k * 2), calories: 2000 }));
    expect(tdeeFromLog({ entries, weights: flat, windowStart: START, windowEnd: day(27) }))
      .toEqual({ kcal: 2000, daysLogged: 14, weighIns: 28 });
  });

  // Four breakfasts of 450 counted as days read 2,242 for someone eating 2,600.
  it("leaves out the days with only breakfast in them", () => {
    const entries = Array.from({ length: 24 }, (_, n) => ({ date: day(n), calories: n % 6 === 0 ? 450 : 2600 }));
    expect(tdeeFromLog({ entries, weights: flat, windowStart: START, windowEnd: day(27) }))
      .toEqual({ kcal: 2600, daysLogged: 20, weighIns: 28 });
  });

  it("needs fourteen whole days, whatever else was logged", () => {
    const entries = Array.from({ length: 16 }, (_, n) => ({ date: day(n), calories: n < 3 ? 400 : 2000 }));
    expect(tdeeFromLog({ entries, weights: flat, windowStart: START, windowEnd: day(27) })).toBeNull();
  });

  it("adds back the deficit a falling trend implies", () => {
    // 0.05 kg/day x 28 = 1.4 kg; 1.4 x 7700 / 28 = 385 kcal/day
    const falling = Array.from({ length: 28 }, (_, n) => ({ date: day(n), weight_kg: 80 - 0.05 * n }));
    const entries = Array.from({ length: 28 }, (_, n) => ({ date: day(n), calories: 2000 }));
    expect(tdeeFromLog({ entries, weights: falling, windowStart: START, windowEnd: day(27) })!.kcal).toBe(2385);
  });

  it("is null under fourteen logged days", () => {
    const entries = Array.from({ length: 13 }, (_, n) => ({ date: day(n), calories: 2000 }));
    expect(tdeeFromLog({ entries, weights: flat, windowStart: START, windowEnd: day(27) })).toBeNull();
  });

  it("is null under seven weigh-ins", () => {
    const entries = Array.from({ length: 28 }, (_, n) => ({ date: day(n), calories: 2000 }));
    expect(tdeeFromLog({ entries, weights: flat.slice(0, 6), windowStart: START, windowEnd: day(27) })).toBeNull();
  });

  it("ignores entries and weigh-ins outside the window", () => {
    const entries = [
      ...Array.from({ length: 14 }, (_, k) => ({ date: day(k * 2), calories: 2000 })),
      { date: shiftISO(START, -1), calories: 9000 },
      { date: day(28), calories: 9000 },
    ];
    expect(tdeeFromLog({ entries, weights: flat, windowStart: START, windowEnd: day(27) })!.kcal).toBe(2000);
  });
});
