import { describe, it, expect } from "vitest";
import { bestStreak, calculateStreak, habitStreak } from "../src/domain/streak";

// No fake timers and no TZ dependency: the current day is an argument.
const TODAY = "2026-05-09";
const YESTERDAY = "2026-05-08";

describe("calculateStreak", () => {
  it("returns 0 for empty completions", () => {
    expect(calculateStreak([], TODAY)).toBe(0);
  });

  it("returns 0 when last completion was 2+ days ago", () => {
    expect(calculateStreak(["2026-05-06", "2026-05-05"], TODAY)).toBe(0);
  });

  it("returns 1 for a single completion today", () => {
    expect(calculateStreak([TODAY], TODAY)).toBe(1);
  });

  it("returns 1 for a single completion yesterday", () => {
    expect(calculateStreak([YESTERDAY], TODAY)).toBe(1);
  });

  it("counts a consecutive streak ending today", () => {
    expect(calculateStreak([TODAY, YESTERDAY, "2026-05-07"], TODAY)).toBe(3);
  });

  it("stops counting at a gap", () => {
    expect(calculateStreak([TODAY, YESTERDAY, "2026-05-07", "2026-05-04"], TODAY)).toBe(3);
  });

  it("counts across a month boundary", () => {
    expect(calculateStreak(["2026-05-01", "2026-04-30", "2026-04-29"], "2026-05-01")).toBe(3);
  });

  it("counts across the BST transition", () => {
    // 29 March 2026 is spring-forward in the UK; dates are plain strings, so a 23-hour day is not a special case.
    expect(calculateStreak(["2026-03-30", "2026-03-29", "2026-03-28"], "2026-03-30")).toBe(3);
  });

  it("ignores a future-dated entry rather than counting it", () => {
    expect(calculateStreak(["2026-05-20"], TODAY)).toBe(0);
  });
});

// 2026-05-09 is a Saturday: its week began on Monday 4 May.
describe("habitStreak", () => {
  it("is the day streak for a daily habit", () => {
    for (const dates of [[], [YESTERDAY], [TODAY, YESTERDAY, "2026-05-07", "2026-05-04"], ["2026-05-06"], ["2026-05-20"]]) {
      expect(habitStreak(dates, null, TODAY)).toBe(calculateStreak(dates, TODAY));
    }
    expect(habitStreak([TODAY, YESTERDAY, "2026-05-07"], null, TODAY)).toBe(3);
  });

  // Two in each of the weeks from 20 and 27 April.
  const TWO_WEEKS = ["2026-04-20", "2026-04-26", "2026-04-28", "2026-05-03"];

  it("counts weeks in a row that met the target, and this one once met", () => {
    expect(habitStreak(TWO_WEEKS, 2, TODAY)).toBe(2);
    expect(habitStreak([...TWO_WEEKS, "2026-05-05"], 2, TODAY)).toBe(2);
    expect(habitStreak([...TWO_WEEKS, "2026-05-05", "2026-05-06"], 2, TODAY)).toBe(3);
  });

  it("never breaks on this week before it ends, and does once it has", () => {
    expect(habitStreak(TWO_WEEKS, 2, "2026-05-10")).toBe(2);
    expect(habitStreak(TWO_WEEKS, 2, "2026-05-11")).toBe(0);
  });

  it("stops at a week that fell short", () => {
    expect(habitStreak(["2026-04-13", "2026-04-14", "2026-04-20", "2026-04-28", "2026-05-03"], 2, TODAY)).toBe(1);
  });

  it("counts Monday to Sunday, not any seven days", () => {
    // Sunday and Monday: one day in each week.
    expect(habitStreak(["2026-05-03", "2026-05-04"], 2, TODAY)).toBe(0);
  });

  it("asks a habit's first week only for the days from when it was added", () => {
    // Added on Friday 2 October: three a week, with three days of it left.
    const days = ["2026-10-02", "2026-10-03", "2026-10-04"];
    expect(habitStreak(days, 5, "2026-10-05", [], "2026-10-02")).toBe(1);
    expect(habitStreak(days, 5, "2026-10-05", [], "2026-08-01")).toBe(0);
    expect(bestStreak(days, 5, "2026-10-05", [], "2026-10-02")).toBe(1);
    // A tick for the Monday before says it had begun by then.
    expect(habitStreak(["2026-09-28", ...days.slice(1)], 5, "2026-10-05", [], "2026-10-02")).toBe(0);
  });

  it("ignores days still to come", () => {
    expect(habitStreak(["2026-05-08", "2026-05-10"], 2, TODAY)).toBe(0);
  });
});

describe("bestStreak", () => {
  it("finds the longest run anywhere in the history", () => {
    expect(bestStreak([], null, TODAY)).toBe(0);
    expect(bestStreak(["2025-01-03", "2025-01-01", "2025-01-02", "2025-01-05", YESTERDAY, TODAY], null, TODAY)).toBe(3);
  });

  it("counts weeks for a weekly habit", () => {
    const dates = ["2026-03-02", "2026-03-03", "2026-03-09", "2026-03-10", "2026-03-16", "2026-04-28", "2026-04-29"];
    expect(bestStreak(dates, 2, TODAY)).toBe(2);
    expect(bestStreak(dates, 1, TODAY)).toBe(3);
  });

  it("leaves out days still to come", () => {
    expect(bestStreak([TODAY, "2026-05-10", "2026-05-11"], null, TODAY)).toBe(1);
  });
});
