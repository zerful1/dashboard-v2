import { describe, it, expect } from "vitest";
import { dayMonth, dayMonthLong, dayMonthYear, listDate, longDate, monthLabel, monthRangeLabel, monthTick, prettyDate, rangeLabel, spokenDate } from "../src/lib/dates";

describe("dayMonthYear", () => {
  it("reads 24 Jun 2026", () => {
    expect(dayMonthYear("2026-06-24")).toBe("24 Jun 2026");
  });
});

// Left to the browser these were "Tue 22 Sept" in Safari, beside "21–27 Sep".
describe("a date with its weekday", () => {
  it("is written one way, whatever the browser", () => {
    expect(prettyDate("2026-09-22")).toBe("Tue 22 Sep");
    expect(longDate("2026-09-20")).toBe("Sunday 20 Sep");
    expect(listDate("2026-09-30", "2026-12-26")).toBe("Wed 30 Sep");
    expect(listDate("2025-11-03", "2026-12-26")).toBe("Mon 3 Nov 2025");
  });
});

describe("dayMonth and dayMonthLong", () => {
  it("names the day with a short month, and the year only outside today's", () => {
    expect(dayMonth("2026-11-09", "2026-10-03")).toBe("9 Nov");
    expect(dayMonth("2025-09-30", "2026-10-03")).toBe("30 Sep 2025");
  });
  it("names the day with a full month, and the year only outside today's", () => {
    expect(dayMonthLong("2026-06-14", "2026-12-24")).toBe("14 June");
    expect(dayMonthLong("2025-12-25", "2026-12-24")).toBe("25 December 2025");
  });
});

describe("rangeLabel", () => {
  it("names a span inside one month", () => {
    expect(rangeLabel("2026-09-24", "2026-09-30", "2026-10-07")).toBe("24–30 Sep");
  });
  it("names both months across a month boundary", () => {
    expect(rangeLabel("2026-09-28", "2026-10-04", "2026-10-07")).toBe("28 Sep – 4 Oct");
  });
  it("names the second year, and only it, across a year boundary", () => {
    expect(rangeLabel("2025-12-29", "2026-01-04", "2026-10-17")).toBe("29 Dec – 4 Jan 2026");
    expect(rangeLabel("2024-12-30", "2025-01-05", "2026-10-17")).toBe("30 Dec – 5 Jan 2025");
  });
  it("adds the year to a span wholly in another year", () => {
    expect(rangeLabel("2025-03-01", "2025-03-07", "2026-10-07")).toBe("1–7 Mar 2025");
  });
});

describe("spokenDate", () => {
  it("reads a date in full, in English, whatever the locale", () => {
    expect(spokenDate("2026-10-06")).toBe("Tuesday 6 October");
  });
});

describe("monthLabel", () => {
  it("names a month of this year in full, and another year's short with its year", () => {
    expect(monthLabel("2026-10-01", "2026-10-14")).toBe("October");
    expect(monthLabel("2025-09-01", "2026-10-14")).toBe("Sep 2025");
  });
});

describe("monthRangeLabel", () => {
  it("names a run of months, with years when either is outside today's", () => {
    expect(monthRangeLabel("2026-02-01", "2026-04-30", "2026-10-14")).toBe("Feb – Apr");
    expect(monthRangeLabel("2025-11-01", "2026-02-28", "2026-10-14")).toBe("Nov 2025 – Feb 2026");
  });
  it("names a single month the way monthLabel does", () => {
    expect(monthRangeLabel("2026-10-01", "2026-10-31", "2026-10-14")).toBe("October");
  });
});

describe("monthTick", () => {
  it("is the short month, with January carrying its year", () => {
    expect(monthTick("2026-10-01")).toBe("Oct");
    expect(monthTick("2026-01-01")).toBe("Jan 2026");
  });
});
