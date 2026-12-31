import { describe, it, expect } from "vitest";
import {
  goalProgress, isFlatRate, projectGoal, rateTone, trendFit, weightGoalReached, type Projection, type ProjectionPoint,
} from "../src/domain/insights/projection";
import { mondayOf, shiftISO } from "../src/domain/date";

const TODAY = "2026-09-30"; // a Wednesday: +14 and +15 days fall in the same week

/** n points ending today, every `step` days, on an exact line at `perWeek`. */
function line(n: number, endValue: number, perWeek: number, step = 1): ProjectionPoint[] {
  return Array.from({ length: n }, (_, i) => {
    const back = (n - 1 - i) * step;
    return { date: shiftISO(TODAY, -back), value: endValue - (perWeek * back) / 7 };
  });
}
const weightGoal = (target_kg: number, start_kg: number | null = 80) => ({ id: "w", kind: "weight" as const, target_kg, start_kg });
const liftGoal = (target_kg: number) => ({ id: "l", kind: "lift" as const, target_kg, start_kg: 60 });

describe("projectGoal: weight", () => {
  it("needs 14 weigh-ins in the last 8 weeks", () => {
    expect(projectGoal(weightGoal(75), line(13, 79, -0.5), TODAY)).toEqual({ goalId: "w", status: "not-enough-data", have: 13, need: 14 });
    expect(projectGoal(weightGoal(75), line(14, 79, -0.5), TODAY).status).toBe("projected");
  });

  it("ignores weigh-ins older than 56 days", () => {
    const old = line(20, 79, -0.5, 7); // weekly, reaching back 133 days
    expect(projectGoal(weightGoal(75), old, TODAY)).toMatchObject({ status: "not-enough-data", have: 8 });
  });

  it("projects the date the trend meets the target, rounded to its Monday", () => {
    // From 79 at -0.5 kg a week, 78 is two weeks away (Mon 12 Oct); floating point may make it 15 days, same Monday.
    const p = projectGoal(weightGoal(78), line(14, 79, -0.5), TODAY);
    expect(p).toMatchObject({ status: "projected", date: "2026-10-12" });
    // Where it stands is the 7-day average, as Weight shows it: three days behind the line.
    expect(p.status === "projected" && p.current).toBe(79.2);
  });

  it("is reached when the 7-day average is at or past the target, in either direction", () => {
    expect(projectGoal(weightGoal(79.5, 82), line(14, 79, -0.5), TODAY).status).toBe("reached");
    expect(projectGoal(weightGoal(78.5, 70), line(14, 79, 0.5), TODAY).status).toBe("reached");
  });

  // Weight said "7-day average 78.5 kg" and, under it, "Goal 78.4 kg reached".
  it("isn't reached while the average is still short of it, however far the line has gone", () => {
    const points = line(28, 79, -0.7); // the line ends on 79, the average on 79.3
    expect(projectGoal(weightGoal(79.2, 82), points, TODAY)).toMatchObject({ status: "projected", date: "2026-09-28", current: 79.3 });
    expect(projectGoal(weightGoal(79.3, 82), points, TODAY)).toMatchObject({ status: "reached" });
  });

  // The line carried on past the last weigh-in, 80 kg, and a goal of 79.2 was "Reached".
  it("claims nothing when the last week has no weigh-in", () => {
    const points = line(28, 80, -0.7).map((p) => ({ ...p, date: shiftISO(p.date, -10) }));
    const goal = weightGoal(79.2, 82);
    expect(projectGoal(goal, points, TODAY)).toEqual({ goalId: "w", status: "stale" });
    expect(goalProgress(goal, projectGoal(goal, points, TODAY))).toBeNull();
    // One weigh-in is enough to judge by again.
    expect(projectGoal(goal, [...points, { date: TODAY, value: 79 }], TODAY).status).toBe("reached");
  });

  it("calls a trend that moves against the goal away, in either direction", () => {
    expect(projectGoal(weightGoal(75, 80), line(14, 79, 0.3), TODAY)).toMatchObject({ status: "away" });
    expect(projectGoal(weightGoal(85, 70), line(14, 79, -0.3), TODAY)).toMatchObject({ status: "away" });
  });

  it("calls under 0.05 kg a week flat", () => {
    expect(projectGoal(weightGoal(75), line(14, 79, -0.04), TODAY)).toMatchObject({ status: "flat" });
  });

  it("says over a year rather than giving a far-off date", () => {
    // 4 kg at -0.06 kg a week is about 67 weeks.
    expect(projectGoal(weightGoal(75), line(14, 79, -0.06), TODAY)).toMatchObject({ status: "over-a-year" });
  });

  // A weight goal set before any weigh-in has no start.
  it("takes the direction from the trend when there is no starting weigh-in", () => {
    expect(projectGoal(weightGoal(78, null), line(14, 79, -0.5), TODAY)).toMatchObject({ status: "projected" });
    expect(projectGoal(weightGoal(78, null), line(14, 79, 0.5), TODAY)).toMatchObject({ status: "away" });
  });
});

describe("projectGoal: lift", () => {
  it("needs 6 sessions in the last 12 weeks", () => {
    expect(projectGoal(liftGoal(80), line(5, 70, 1, 7), TODAY)).toMatchObject({ status: "not-enough-data", have: 5, need: 6 });
    expect(projectGoal(liftGoal(80), line(6, 70, 1, 7), TODAY).status).toBe("projected");
  });

  it("is reached once any session in the window lifted the target", () => {
    const points = [...line(6, 70, 1, 7).slice(0, 5), { date: TODAY, value: 80 }];
    expect(projectGoal(liftGoal(80), points, TODAY).status).toBe("reached");
  });

  // Reaching a lift goal is a fact (one set at the target), not a trend, so it needs no minimum number of sessions.
  it("is reached on a lifted target even with fewer than 6 sessions", () => {
    const points = [...line(4, 70, 1, 7).slice(0, 3), { date: TODAY, value: 75 }];
    expect(projectGoal(liftGoal(75), points, TODAY).status).toBe("reached");
  });

  it("calls under 0.1 kg a week flat, and a falling trend away", () => {
    expect(projectGoal(liftGoal(80), line(6, 70, 0.05, 7), TODAY)).toMatchObject({ status: "flat" });
    expect(projectGoal(liftGoal(80), line(6, 70, -1, 7), TODAY)).toMatchObject({ status: "away" });
  });
});

// Weight and Home show this rate with or without a goal, and it must be the number Insights projects from.
describe("trendFit", () => {
  it("needs 14 points inside the window", () => {
    expect(trendFit("weight", line(13, 79, -0.5), TODAY)).toEqual({ status: "not-enough-data", have: 13, need: 14 });
  });

  it("leaves out a point exactly 56 days back, and counts today", () => {
    const recent = line(13, 79, -0.5); // today and the 12 days before it
    expect(trendFit("weight", [{ date: shiftISO(TODAY, -56), value: 90 }, ...recent], TODAY).status).toBe("not-enough-data");
    expect(trendFit("weight", [{ date: shiftISO(TODAY, -55), value: 79.5 }, ...recent], TODAY).status).toBe("fit");
  });

  it("gives the rate per week, the line's value today, and the 7-day average a goal is judged by", () => {
    const fit = trendFit("weight", line(14, 79, -0.5), TODAY);
    expect(fit.status === "fit" && fit.ratePerWeek).toBeCloseTo(-0.5, 6);
    expect(fit.status === "fit" && fit.onLine).toBeCloseTo(79, 6);
    expect(fit.status === "fit" && fit.current).toBe(79.2);
  });

  it("is the rate a projection reports", () => {
    const points = line(14, 79, -0.5);
    const p = projectGoal(weightGoal(75), points, TODAY);
    const fit = trendFit("weight", points, TODAY);
    expect(p.status === "projected" && fit.status === "fit" && p.ratePerWeek === fit.ratePerWeek).toBe(true);
  });
});

// The one rule for "reached": the goal line says it and the rate stops being green by the same test.
describe("weightGoalReached", () => {
  it("is reached at or past the target, in the direction from where it started", () => {
    expect(weightGoalReached({ target_kg: 78, start_kg: 84 }, 78)).toBe(true);
    expect(weightGoalReached({ target_kg: 78, start_kg: 84 }, 77.9)).toBe(true);
    expect(weightGoalReached({ target_kg: 78, start_kg: 84 }, 78.1)).toBe(false);
    expect(weightGoalReached({ target_kg: 85, start_kg: 80 }, 85.2)).toBe(true);
    expect(weightGoalReached({ target_kg: 85, start_kg: 80 }, 84.9)).toBe(false);
  });

  it("with no start, takes the direction from where the weight is now", () => {
    expect(weightGoalReached({ target_kg: 78, start_kg: null }, 79)).toBe(false);
    expect(weightGoalReached({ target_kg: 78, start_kg: null }, 78)).toBe(true);
  });

  // Set at the weight itself, to stay there: it said "Reached" at any weight at all.
  it("is reached at a weight meant to be kept only while it is kept, to half a kilo", () => {
    const stay = { target_kg: 80, start_kg: 80 };
    for (const kg of [80, 79.5, 80.5]) expect(weightGoalReached(stay, kg)).toBe(true);
    for (const kg of [79.4, 80.6, 86]) expect(weightGoalReached(stay, kg)).toBe(false);
  });

  it("dates the way back to it, and says when the trend leads off", () => {
    const back = projectGoal(weightGoal(80), line(20, 82, -0.5), TODAY);
    expect(back).toMatchObject({ status: "projected", ratePerWeek: expect.closeTo(-0.5) as number });
    expect(projectGoal(weightGoal(80), line(20, 82, 0.5), TODAY).status).toBe("away");
    expect(projectGoal(weightGoal(80), line(20, 80.1, 0.02), TODAY).status).toBe("reached");
    expect(rateTone({ ratePerWeek: -0.5, current: 82 }, weightGoal(80))).toBe("good");
    expect(rateTone({ ratePerWeek: 0.5, current: 82 }, weightGoal(80))).toBe("neutral");
  });
});

// The rate line's colour rule, shared with the composition line.
describe("rateTone", () => {
  const fit = (ratePerWeek: number, current = 80) => ({ ratePerWeek, current });
  const goal = (target_kg: number, start_kg: number | null = 84) => ({ target_kg, start_kg });

  it("is good toward the goal, neutral away from it or with none", () => {
    expect(rateTone(fit(-0.4), goal(78))).toBe("good");
    expect(rateTone(fit(0.4), goal(78))).toBe("neutral");
    expect(rateTone(fit(-0.4), null)).toBe("neutral");
    expect(rateTone(fit(0.4), goal(85, 76))).toBe("good"); // a bulk
  });

  // trendTone alone calls the second one good: 77.5 is nearer 78 than 77.3 was.
  it("is neutral once the goal is reached, even drifting back toward it", () => {
    expect(rateTone(fit(-0.5, 77.9), goal(78))).toBe("neutral");
    expect(rateTone(fit(0.2, 77.5), goal(78))).toBe("neutral");
  });
});

// One "flat" test for the rate line, composition line and projection, so they always agree.
describe("isFlatRate", () => {
  it("is flat under the kind's threshold, and moving at it", () => {
    expect(isFlatRate("weight", -0.049)).toBe(true);
    expect(isFlatRate("weight", 0.049)).toBe(true);
    expect(isFlatRate("weight", -0.05)).toBe(false);
    expect(isFlatRate("weight", 0.05)).toBe(false);
    expect(isFlatRate("lift", 0.099)).toBe(true);
    expect(isFlatRate("lift", 0.1)).toBe(false);
  });
});

describe("a lift goal's progress", () => {
  // Six sessions at 80 to 85: the trend stands at 86 by now, which nobody has lifted.
  const lifted = [80, 81, 82, 83, 84, 85].map((value, i) => ({ date: shiftISO(TODAY, -42 + i * 7), value }));

  it("counts from the heaviest set, so a goal set today has come nowhere yet", () => {
    const p = projectGoal({ id: "l", kind: "lift", target_kg: 95, start_kg: 85 }, lifted, TODAY);
    expect(p).toMatchObject({ status: "projected", current: 85 });
    expect(goalProgress({ kind: "lift", start_kg: 85, target_kg: 95 }, p)).toBe(0);
    expect(goalProgress({ kind: "lift", start_kg: 80, target_kg: 95 }, p)).toBeCloseTo(1 / 3);
  });

  it("still dates the target from the trend", () => {
    // A kilo a week, 86 now: 95 is nine weeks off, not ten.
    const p = projectGoal({ id: "l", kind: "lift", target_kg: 95, start_kg: 85 }, lifted, TODAY);
    expect(p).toMatchObject({ date: mondayOf(shiftISO(TODAY, 63)) });
  });
});

describe("goalProgress", () => {
  const at = (current: number): Projection => ({ goalId: "g", status: "projected", date: "2026-11-09", ratePerWeek: -0.4, current });

  it("is the share of the way from the start to the target, down or up", () => {
    expect(goalProgress({ kind: "weight", start_kg: 80, target_kg: 70 }, at(77.5))).toBeCloseTo(0.25);
    expect(goalProgress({ kind: "lift", start_kg: 60, target_kg: 80 }, at(70))).toBeCloseTo(0.5);
  });

  it("is empty behind the start, and full only when reached", () => {
    expect(goalProgress({ kind: "weight", start_kg: 80, target_kg: 70 }, at(82))).toBe(0);
    expect(goalProgress({ kind: "lift", start_kg: 60, target_kg: 80 }, at(81))).toBe(0.99);
    expect(goalProgress({ kind: "lift", start_kg: 60, target_kg: 80 }, { goalId: "g", status: "reached", current: 80 })).toBe(1);
  });

  // Back at 100 after a layoff, for a target of 120 lifted last year: 99% of a way that isn't there.
  it("is unknown for a lift that started past its target", () => {
    expect(goalProgress({ kind: "lift", start_kg: 125, target_kg: 120 }, at(100))).toBeNull();
    expect(goalProgress({ kind: "lift", start_kg: 120, target_kg: 120 }, at(100))).toBeNull();
  });

  it("is unknown without a start or a current value", () => {
    expect(goalProgress({ kind: "weight", start_kg: null, target_kg: 70 }, at(77))).toBeNull();
    expect(goalProgress({ kind: "weight", start_kg: null, target_kg: 70 }, { goalId: "g", status: "reached", current: 70 })).toBeNull();
    expect(goalProgress({ kind: "weight", start_kg: 80, target_kg: 70 }, { goalId: "g", status: "not-enough-data", have: 2, need: 14 })).toBeNull();
  });
});
