import { describe, it, expect } from "vitest";
import {
  doneThisWeek, lastSevenDays, markDay, markMonthDay, monthGrid, shiftMonth, streakText, weekdayInitial, weekText,
} from "../src/domain/habits";
import type { HabitSummary } from "../src/types";

const habit = (streak: number, recent: string[]): HabitSummary => ({
  id: "h", user_id: "u", name: "Skincare", emoji: null, per_week: null, sort_order: 1, created_at: "", created: "", streak, recent,
});

describe("lastSevenDays", () => {
  it("runs the 7 days ending today, oldest first, across a month end", () => {
    expect(lastSevenDays("2026-10-02")).toEqual([
      "2026-09-26", "2026-09-27", "2026-09-28", "2026-09-29", "2026-09-30", "2026-10-01", "2026-10-02",
    ]);
  });
});

describe("weekdayInitial", () => {
  it("names each day by its initial", () => {
    // 2026-09-28 is a Monday.
    expect(lastSevenDays("2026-10-04").map(weekdayInitial).join("")).toBe("MTWTFSS");
  });
});

describe("markDay", () => {
  it("extends the run that ended yesterday when today is marked", () => {
    const h = markDay(habit(3, ["2026-10-01", "2026-10-02", "2026-10-03"]), "2026-10-04", true, "2026-10-04");
    expect(h.streak).toBe(4);
    expect(h.recent).toEqual(["2026-10-01", "2026-10-02", "2026-10-03", "2026-10-04"]);
  });

  it("starts a run when yesterday was missed", () => {
    expect(markDay(habit(0, ["2026-10-01"]), "2026-10-04", true, "2026-10-04").streak).toBe(1);
  });

  it("takes today back off the run", () => {
    const h = markDay(habit(4, ["2026-10-01", "2026-10-02", "2026-10-03", "2026-10-04"]), "2026-10-04", false, "2026-10-04");
    expect(h.streak).toBe(3);
    expect(h.recent).toEqual(["2026-10-01", "2026-10-02", "2026-10-03"]);
  });

  it("leaves the streak to the refetch when another day changes", () => {
    const h = markDay(habit(1, ["2026-10-04"]), "2026-10-02", true, "2026-10-04");
    expect(h.streak).toBe(1);
    expect(h.recent).toEqual(["2026-10-02", "2026-10-04"]);
  });

  it("changes nothing when the day is already as asked", () => {
    const h = habit(1, ["2026-10-04"]);
    expect(markDay(h, "2026-10-04", true, "2026-10-04")).toBe(h);
  });
});

describe("markDay with a day older than the strip", () => {
  // The month view ticks any day; the list must not grow one it doesn't show.
  it("leaves the summary alone", () => {
    const h = habit(1, ["2026-10-04"]);
    expect(markDay(h, "2026-09-27", true, "2026-10-04")).toBe(h);
    expect(markDay(h, "2026-09-28", true, "2026-10-04").recent).toEqual(["2026-09-28", "2026-10-04"]);
  });
});

// Sunday 2026-10-04: its week began on Monday 28 September.
describe("markDay for a weekly habit", () => {
  const weekly = (streak: number, recent: string[]) => ({ ...habit(streak, recent), per_week: 3 });
  const two = ["2026-09-28", "2026-09-30"];

  it("moves the streak only when a tick meets the week", () => {
    expect(markDay(weekly(2, ["2026-09-28"]), "2026-10-04", true, "2026-10-04").streak).toBe(2);
    expect(markDay(weekly(2, two), "2026-10-04", true, "2026-10-04").streak).toBe(3);
    // Any day of this week can be the one that meets it.
    expect(markDay(weekly(2, two), "2026-10-01", true, "2026-10-04").streak).toBe(3);
    expect(markDay(weekly(3, [...two, "2026-10-01"]), "2026-10-04", true, "2026-10-04").streak).toBe(3);
  });

  it("takes the week back off when a tick is undone", () => {
    const met = weekly(3, [...two, "2026-10-04"]);
    expect(markDay(met, "2026-09-30", false, "2026-10-04").streak).toBe(2);
  });

  it("doesn't count last week's days, which the strip also shows", () => {
    // Tuesday: the strip reaches back to Wednesday 30 September.
    const h = weekly(1, ["2026-09-30", "2026-10-01", "2026-10-05"]);
    expect(doneThisWeek(h, "2026-10-06")).toBe(1);
    expect(markDay(h, "2026-10-06", true, "2026-10-06").streak).toBe(1);
  });
});

describe("markMonthDay", () => {
  it("adds and removes a day, in order, leaving the best streak to the refetch", () => {
    const m = { days: ["2026-10-04"], best: 2, per_week: null };
    expect(markMonthDay(m, "2026-10-02", true)).toEqual({ days: ["2026-10-02", "2026-10-04"], best: 2, per_week: null });
    expect(markMonthDay(m, "2026-10-04", false)).toEqual({ days: [], best: 2, per_week: null });
    expect(markMonthDay(m, "2026-10-04", true)).toBe(m);
  });
});

describe("habit words", () => {
  it("names the streak by its unit", () => {
    expect(streakText(3, null)).toBe("3-day streak");
    expect(streakText(3, 2)).toBe("3-week streak");
  });

  it("counts this week for a weekly habit only", () => {
    const h = habit(0, ["2026-10-01", "2026-10-05", "2026-10-06"]);
    expect(weekText({ ...h, per_week: 3 }, "2026-10-06")).toBe("2 of 3 this week");
    expect(weekText(h, "2026-10-06")).toBeNull();
  });

  it('never counts "2 of 1"', () => {
    const h = habit(0, ["2026-10-05", "2026-10-06"]);
    expect(weekText({ ...h, per_week: 1 }, "2026-10-06")).toBe("2 this week, aim 1");
    expect(weekText({ ...h, per_week: 2 }, "2026-10-06")).toBe("2 of 2 this week");
  });
});

describe("months", () => {
  it("steps across a year end", () => {
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2025-12", 1)).toBe("2026-01");
  });

  it("lays a month out Monday first", () => {
    // 1 December 2026 is a Tuesday, 1 February 2027 a Monday, 1 November 2026 a Sunday.
    expect(monthGrid("2026-12").blanks).toBe(1);
    expect(monthGrid("2026-12").days).toHaveLength(31);
    expect(monthGrid("2027-02")).toMatchObject({ blanks: 0 });
    expect(monthGrid("2027-02").days.at(-1)).toBe("2027-02-28");
    expect(monthGrid("2026-11").blanks).toBe(6);
  });
});

describe("weekText with time off", () => {
  // 2026-12-21 is a Monday.
  const weekly = (recent: string[], created = "") => ({ recent, per_week: 3, created });
  const off = (start_date: string, end_date: string) => [{ start_date, end_date }];

  it("caps the target at the days left after empty days off", () => {
    expect(weekText(weekly(["2026-12-22"]), "2026-12-24", off("2026-12-23", "2026-12-27"))).toBe("1 of 2 this week");
  });

  it("leaves a day off that was ticked in the week", () => {
    expect(weekText(weekly(["2026-12-23"]), "2026-12-24", off("2026-12-23", "2026-12-27"))).toBe("1 of 3 this week");
  });

  it("and at the days left after it was added", () => {
    expect(weekText(weekly(["2026-12-26"], "2026-12-26T09:00:00.000Z"), "2026-12-26")).toBe("1 of 2 this week");
    expect(weekText(weekly(["2026-12-26"], "2026-12-01T09:00:00.000Z"), "2026-12-26")).toBe("1 of 3 this week");
  });

  it("moves the streak on the tick that meets the lowered target", () => {
    const h = { ...habit(1, ["2026-12-21"]), per_week: 3 };
    expect(markDay(h, "2026-12-22", true, "2026-12-22", off("2026-12-23", "2026-12-27")).streak).toBe(2);
    expect(markDay(h, "2026-12-22", true, "2026-12-22").streak).toBe(1);
    // Off from Monday on, a first tick asks no more of the week than itself.
    expect(markDay({ ...h, recent: [] }, "2026-12-22", true, "2026-12-22", off("2026-12-21", "2026-12-27")).streak).toBe(2);
  });

  it("says a week wholly off is off", () => {
    expect(weekText(weekly([]), "2026-12-24", off("2026-12-19", "2026-12-29"))).toBe("Off this week");
  });
});
