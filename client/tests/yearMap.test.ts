import { describe, it, expect, vi, afterEach } from "vitest";
import { shiftISO } from "@dashboard/shared";
import { drawYear, overDate } from "../src/features/year/drawYear";
import { dayAt, monthLabels, monthStarts, spot, yearMap, yearStart } from "../src/features/year/yearMap";

// A Wednesday; its week starts on 21 December.
const TODAY = "2026-12-23";
const weights = (n: number) => Array.from({ length: n }, (_, i) => ({ date: shiftISO(TODAY, -i), weight_kg: 80 + (i % 3) }));
const mapOf = (over: Partial<Parameters<typeof yearMap>[0]> = {}) => yearMap({ weights: weights(400), sessions: [], peaks: [], timeOff: [], today: TODAY, ...over });
const off = (start_date: string, end_date: string) => ({ id: "o", user_id: "u", start_date, end_date, reason: "Holiday", created_at: "" });

describe("the year as land", () => {
  it("is 53 weeks at most, this week at the top and Monday on the left", () => {
    const map = mapOf()!;
    expect(map.weeks).toBe(53);
    expect(map.start).toBe("2025-12-22");
    expect(spot(map, TODAY)).toEqual({ col: 2, row: 0 });
    expect(dayAt(map, 0, 1)).toBe("2026-12-14");
    for (const d of [TODAY, "2026-07-05", "2026-01-01"]) expect(dayAt(map, spot(map, d).col, spot(map, d).row)).toBe(d);
  });

  it("never picks a day still to come, or one before the first entry", () => {
    expect(dayAt(mapOf()!, 6, 0)).toBe(TODAY);
    const short = mapOf({ weights: weights(3) })!;
    expect(short.first).toBe("2026-12-21");
    expect(dayAt(short, 0, 11)).toBe("2026-12-21");
  });

  it("gives a new account's few days ordinary rows, and nothing at all none", () => {
    expect(mapOf({ weights: weights(3) })!.weeks).toBe(12);
    expect(mapOf({ weights: [] })).toBeNull();
    // Workouts alone are enough to show.
    expect(mapOf({ weights: [], sessions: [{ date: "2026-12-01" }] })!.first).toBe("2026-12-01");
  });

  it("fetches from the January before its first row, so a year's count is of the whole year", () => {
    expect(yearStart(TODAY)).toBe("2025-01-01");
    expect(yearStart("2027-01-20")).toBe("2026-01-01");
  });

  it("keeps time off to the days on the map", () => {
    const map = mapOf({ timeOff: [off("2026-12-20", "2027-01-05"), off("2024-01-01", "2024-01-09")] })!;
    expect(map.off).toHaveLength(1);
    expect(dayAt(map, map.off[0]!.to % 7, map.weeks - 1 - Math.floor(map.off[0]!.to / 7))).toBe(TODAY);
  });

  // On a 320 px phone the oldest, held on the map, stood on the one before it.
  it("leaves out the oldest month's name where it would run into the next", () => {
    // The first of January is in the bottom row then.
    const map = mapOf({ today: "2026-12-31" })!;
    expect(monthLabels(map, 700)).toHaveLength(12);
    const small = monthLabels(map, 215);
    expect(small.map((m) => m.date.slice(5, 7))).toEqual(["02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"]);
    small.slice(1).forEach((m, i) => expect(small[i]!.at - m.at).toBeGreaterThan(12));
  });

  // In the first week of a month its name lay on the line along the top, as if crossed out.
  it("keeps a month just begun below the line along the top, or leaves it out", () => {
    const map = mapOf({ today: "2027-01-01" })!;
    const names = (h: number) => monthLabels(map, h).map((m) => m.date.slice(0, 7));
    const [nov, dec, jan] = monthLabels(map, 300).slice(-3);
    expect(names(300).slice(-3)).toEqual(["2026-11", "2026-12", "2027-01"]);
    expect(jan!.at).toBe(10);
    expect(dec!.at - jan!.at).toBeGreaterThanOrEqual(14);
    expect(nov!.at).toBeGreaterThan(dec!.at);
    // On a map this low it would run into December.
    expect(names(215).at(-1)).toBe("2026-12");
  });

  it("names every month that starts on it", () => {
    expect(monthStarts(mapOf()!).map((m) => m.date.slice(0, 7))).toEqual(Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, "0")}`));
  });
});

/** Draws with a stand-in canvas, 7 px to a letter, and gives where each name starts and ends, and how high it stands. */
function names(width: number, peaks: [date: string, exercise_name: string][]): Record<string, [from: number, to: number, y: number]> {
  const said: Record<string, [number, number, number]> = {};
  const drawn: Record<string | symbol, unknown> = {
    measureText: (t: string) => ({ width: t.length * 7 }),
    fillText: (t: string, x: number, y: number) => /[a-z]/i.test(t) && (said[t] = [Math.round(x), Math.round(x) + t.length * 7, Math.round(y)]),
  };
  // Anything else it asks of the canvas does nothing.
  const ctx = new Proxy(drawn, { get: (o, k) => (k in o ? o[k] : () => {}) });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as never);
  drawYear(mapOf({ peaks: peaks.map(([date, exercise_name]) => ({ date, exercise_name, weightKg: 50, reps: 8, biggest: true })) })!, width, 600, false);
  return said;
}

describe("the names on the whole year", () => {
  afterEach(() => vi.restoreAllMocks());

  it("writes a record's name whole: beside its peak, under it where neither side has the room, or not at all", () => {
    // A Friday, with 157 px to its left and 83 to its right.
    const [from, to, y] = names(260, [["2026-09-11", "Leg Press"]])["Leg Press 50"]!;
    expect([from, to]).toEqual([73, 157]);
    expect(names(260, [["2026-09-11", "Machine Shoulder Press"]])).toEqual({ "Machine Shoulder Press 50": [80, 255, y + 15] });
    expect(names(260, [["2026-09-11", "A name of nearly forty letters, too long"]])).toEqual({});
  });

  // On a phone a row is half as high as a name, and the newest week's was cut in two by the map's edge.
  it("keeps a name whole in the first and the last row", () => {
    const newest = names(260, [[TODAY, "Curl"]])["Curl 50"]![2];
    const oldest = names(260, [[mapOf()!.start, "Curl"]])["Curl 50"]![2];
    expect([newest, oldest]).toEqual([7, 593]);
  });

  it("goes to the other side of the peak when the near one is taken", () => {
    // The Sunday's name is placed first and reaches back over the Thursday's right-hand side.
    const said = names(260, [["2026-09-10", "Curl"], ["2026-09-13", "Pull Down"]]);
    const [from, to, y] = said["Curl 50"]!;
    expect([from >= 0, to < 130, y]).toEqual([true, true, said["Pull Down 50"]![2]]);
  });

  it("never lies over another record's peak", () => {
    // Under the newer peak is where the older one stands, a week further down.
    const said = names(260, [["2026-09-04", "Curl"], ["2026-09-11", "Machine Shoulder Press"]]);
    expect(said["Curl 50"]).toBeDefined();
    expect(said["Machine Shoulder Press 50"]![2]).toBeLessThan(said["Curl 50"]![2] - 15);
  });

  it("keeps clear of the corners round the day it opens on", () => {
    // Yesterday, in the top row: the name of a record the day before it would run across them.
    const yesterday = shiftISO(TODAY, -1);
    const [from, to, y] = names(393, [[shiftISO(TODAY, -2), "Curl"]])["Curl 50"]!;
    const col = (new Date(`${yesterday}T12:00:00Z`).getUTCDay() + 6) % 7;
    const x = ((col + 0.5) * 393) / 7;
    expect(to <= x - 13 || from >= x + 13 || y - 7 >= 26).toBe(true);
  });

  it("goes over the peak when the day beside it has taken the room under both", () => {
    const said = names(260, [["2026-09-10", "Machine Shoulder Press"], ["2026-09-11", "Machine Preacher Curl"]]);
    expect(said["Machine Preacher Curl 50"]![2] - said["Machine Shoulder Press 50"]![2]).toBe(30);
  });

  // 83.5 was written across the 14, though its middle was well clear of it.
  it("writes no height over a date, whichever way its line runs", () => {
    const [colW, rowH] = [49, 56];
    // Level, just after the date of the first day: the start of it would touch.
    expect(overDate(34, 11, 0, colW, rowH)).toBe(true);
    expect(overDate(38, 11, 0, colW, rowH)).toBe(false);
    // Coming up to the next day's date from the left, and to next week's from above.
    expect(overDate(45, 11, 0, colW, rowH)).toBe(true);
    expect(overDate(14, 48, 0, colW, rowH)).toBe(false);
    expect(overDate(14, 48, Math.PI / 2, colW, rowH)).toBe(true);
    // Across the middle of the day there is nothing to touch.
    expect(overDate(24, 36, 0, colW, rowH)).toBe(false);
  });
});
