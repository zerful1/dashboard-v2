import { describe, it, expect } from "vitest";
import { projectionText } from "../src/features/insights/projectionText";

const TODAY = "2026-10-03";

describe("projectionText", () => {
  it("reads every status as a sentence, a projected one with its rate apart", () => {
    expect(projectionText({ goalId: "g", status: "projected", date: "2026-11-09", ratePerWeek: -0.44, current: 78 }, "weight", TODAY))
      .toEqual({ text: "around 9 Nov", rate: "−0.4 kg a week" });
    expect(projectionText({ goalId: "g", status: "reached", current: 75 }, "weight", TODAY)).toEqual({ text: "Reached" });
    expect(projectionText({ goalId: "g", status: "not-enough-data", have: 4, need: 6 }, "lift", TODAY))
      .toEqual({ text: "Not enough data yet (4 of 6 sessions)" });
    expect(projectionText({ goalId: "g", status: "not-enough-data", have: 9, need: 14 }, "weight", TODAY))
      .toEqual({ text: "Not enough data yet (9 of 14 weigh-ins)" });
    expect(projectionText({ goalId: "g", status: "away", ratePerWeek: 0.3, current: 79 }, "weight", TODAY))
      .toEqual({ text: "Trending away from this goal (+0.3 kg a week)" });
    expect(projectionText({ goalId: "g", status: "flat", ratePerWeek: 0.01, current: 79 }, "weight", TODAY)).toEqual({ text: "Flat at this rate" });
    expect(projectionText({ goalId: "g", status: "over-a-year", ratePerWeek: -0.06, current: 79 }, "weight", TODAY))
      .toEqual({ text: "Over a year away at this rate" });
  });

  // A lift done with bodyweight alone has no weight to project, and said "0 of 6 sessions" however often it was done.
  it("says a lift has no sets with weight, not that it needs more sessions", () => {
    expect(projectionText({ goalId: "g", status: "not-enough-data", have: 0, need: 6 }, "lift", TODAY)).toEqual({ text: "No sets with weight in the last 12 weeks" });
    expect(projectionText({ goalId: "g", status: "not-enough-data", have: 0, need: 14 }, "weight", TODAY)).toEqual({ text: "Not enough data yet (0 of 14 weigh-ins)" });
  });

  it("says so when there is no weigh-in to judge by", () => {
    expect(projectionText({ goalId: "g", status: "stale" }, "weight", TODAY)).toEqual({ text: "No weigh-in in 7 days" });
  });

  // Dates round down to their Monday, so a projection later this week once came out as a past date.
  it("says this week for a projection that falls in the current week", () => {
    expect(projectionText({ goalId: "g", status: "projected", date: "2026-09-28", ratePerWeek: -0.5, current: 78.1 }, "weight", TODAY))
      .toEqual({ text: "this week", rate: "−0.5 kg a week" });
    expect(projectionText({ goalId: "g", status: "projected", date: "2026-10-05", ratePerWeek: -0.5, current: 78.4 }, "weight", TODAY))
      .toEqual({ text: "around 5 Oct", rate: "−0.5 kg a week" });
  });

  // A date in another year says so.
  it("names the year of a projected date next year", () => {
    expect(projectionText({ goalId: "g", status: "projected", date: "2027-01-11", ratePerWeek: 0.5, current: 70 }, "lift", TODAY))
      .toEqual({ text: "around 11 Jan 2027", rate: "+0.5 kg a week" });
  });
});
