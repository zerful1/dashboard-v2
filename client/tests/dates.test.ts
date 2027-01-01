import { describe, it, expect } from "vitest";
import { dayMonth, dayMonthLong, dayMonthYear, listDate, longDate, monthLabel, monthRangeLabel, monthTick, rangeLabel, shortDate, spokenDate } from "../src/lib/dates";

describe("dayMonthYear", () => {
  it("reads 24 Jun 2026", () => {
    expect(dayMonthYear("2026-06-24")).toBe("24 Jun 2026");
  });
});

// Left to the browser these were "Tue 22 Sept" in Safari, beside "21–27 Sep".
describe("a date with its weekday", () => {
  it("is written one way, whatever the browser", () => {
    expect(longDate("2026-09-20", "2026-09-22")).toBe("Sunday 20 Sep");
    expect(listDate("2026-09-30", "2026-12-26")).toBe("Wed 30 Sep");
    expect(listDate("2025-11-03", "2026-12-26")).toBe("Mon 3 Nov 2025");
  });

  // Food opened on 5 January 2026 was headed "Mon 5 Jan" on 1 January 2027, the day after next Sunday.
  it("says its year at the head of a page too, and gives up the weekday where both don't fit", () => {
    expect(longDate("2026-01-05", "2027-01-01")).toBe("Monday 5 Jan 2026");
    expect(shortDate("2026-01-05", "2027-01-01")).toBe("5 Jan 2026");
    expect(shortDate("2026-12-30", "2027-01-01")).toBe("Wed 30 Dec");
  });
});

describe("dayMonth and dayMonthLong", () => {
  it("names the day with a short month, and the year only outside today's", () => {
    expect(dayMonth("2026-11-09", "2026-10-03")).toBe("9 Nov");
    expect(dayMonth("2025-09-30", "2026-10-03")).toBe("30 Sep 2025");
    // The same day a year before.
    expect(dayMonth("2025-10-03", "2026-10-03")).toBe("3 Oct 2025");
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

// Every day before 1 January is in another year, and for months nearly every date in the app would have carried it.
describe("in the first days of a year", () => {
  const today = "2027-01-01";

  it("leaves the year off what has just been", () => {
    expect(listDate("2026-12-31", today)).toBe("Thu 31 Dec");
    expect(dayMonth("2026-12-18", today)).toBe("18 Dec");
    expect(monthLabel("2026-12-01", today)).toBe("December");
    expect(rangeLabel("2026-12-21", "2026-12-27", today)).toBe("21–27 Dec");
    expect(rangeLabel("2026-12-28", "2027-01-03", today)).toBe("28 Dec – 3 Jan");
    expect(monthRangeLabel("2026-11-01", "2027-01-31", today)).toBe("Nov – Jan");
  });

  it("says it from half a year back, and on the day of the same name", () => {
    expect(dayMonth("2026-07-03", today)).toBe("3 Jul");
    expect(dayMonth("2026-07-02", today)).toBe("2 Jul 2026");
    expect(monthLabel("2026-06-01", today)).toBe("Jun 2026");
    expect(rangeLabel("2026-06-22", "2026-06-28", today)).toBe("22–28 Jun 2026");
    expect(listDate("2026-01-01", today)).toBe("Thu 1 Jan 2026");
  });

  // Time off is listed with what is to come: "20–27 Dec" would have been last month's.
  it("says it of a day as far ahead, and of any day in the year to come", () => {
    expect(rangeLabel("2027-12-20", "2027-12-27", today)).toBe("20–27 Dec 2027");
    expect(rangeLabel("2027-02-10", "2027-02-12", today)).toBe("10–12 Feb");
    expect(rangeLabel("2027-02-10", "2027-02-12", "2026-12-31")).toBe("10–12 Feb 2027");
    expect(rangeLabel("2026-12-28", "2027-01-03", "2026-12-31")).toBe("28 Dec – 3 Jan");
  });
});
