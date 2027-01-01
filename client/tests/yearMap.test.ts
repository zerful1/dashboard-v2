import { describe, it, expect } from "vitest";
import { shiftISO } from "@dashboard/shared";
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
