import { describe, it, expect, vi } from "vitest";
import { shiftISO } from "@dashboard/shared";
import { generateHistory, historyEnd } from "../src/db/seedDev";

const SEED = 1;
const END = "2026-12-24";
// One end date for each weekday.
const WEEK = Array.from({ length: 7 }, (_, i) => shiftISO(END, i));

// Monday first, as each era of the seed lays its week out.
const ERA_1: Record<number, string> = { 0: "Upper A", 2: "Upper B", 4: "Legs" };
const ERA_2: Record<number, string> = { 0: "Legs", 1: "Pull", 2: "Push", 4: "Lower", 5: "Upper" };

const weekday = (iso: string) => (new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7;

/** Everything but the ids, which are new on every run, with each date counted from the end. */
function shapeOf(end: string) {
  const h = generateHistory(SEED, end);
  const before = (date: string) => (Date.parse(end) - Date.parse(date)) / 86_400_000;
  const sessionBefore = new Map(h.sessions.map((s) => [s.id, before(s.date)]));
  return {
    sessions: h.sessions.map(({ id: _id, date, ...s }) => ({ ...s, before: before(date) })),
    sets: h.sets.map(({ id: _id, session_id, ...s }) => ({ ...s, before: sessionBefore.get(session_id) })),
    cardio: h.cardio.map(({ id: _id, session_id, ...c }) => ({ ...c, before: sessionBefore.get(session_id) })),
    weights: h.weights.map(({ id: _id, date, ...w }) => ({ ...w, before: before(date) })),
  };
}

describe("seedDev history", () => {
  it("ends yesterday by this computer's clock", () => {
    expect(historyEnd(new Date(2026, 11, 25, 0, 30))).toBe("2026-12-24");
    expect(historyEnd(new Date(2027, 0, 1, 23, 30))).toBe("2026-12-31");
  });

  it("reaches the end date given and leaves the day after it empty", () => {
    for (const end of WEEK) {
      const { sessions, weights } = generateHistory(SEED, end);
      for (const rows of [sessions, weights]) {
        const newest = rows.map((r) => r.date).sort().at(-1)!;
        expect(newest <= end).toBe(true);
        expect(newest >= shiftISO(end, -4)).toBe(true);
      }
    }
  });

  it("trains only on the weekdays of each era's split", () => {
    for (const end of WEEK) {
      for (const s of generateHistory(SEED, end).sessions) {
        const era = s.date < shiftISO(end, -118) ? ERA_1 : ERA_2;
        expect(s.date >= shiftISO(end, -202)).toBe(true);
        expect(s.day_name).toBe(era[weekday(s.date)]);
      }
    }
  });

  it("only slides when the end date moves by whole weeks", () => {
    const early = shapeOf("2026-08-23");
    const late = shapeOf(shiftISO("2026-08-23", 7 * 53));
    const perEra = (sessions: { before: number }[]) => [
      sessions.filter((s) => s.before > 118).length,
      sessions.filter((s) => s.before <= 118).length,
    ];
    expect(Math.min(...perEra(early.sessions))).toBeGreaterThan(0);
    expect(perEra(late.sessions)).toEqual(perEra(early.sessions));
    expect(late).toEqual(early);
  });

  it("gives the same data twice for one seed and end date", () => {
    expect(shapeOf(END)).toEqual(shapeOf(END));
  });

  it("does not run when imported", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const exit = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
    vi.resetModules();
    const seed = await import("../src/db/seedDev.js");
    await new Promise((resolve) => setImmediate(resolve));
    expect(seed.generateHistory).toBeTypeOf("function");
    expect(error).not.toHaveBeenCalled();
    expect(exit).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });
});
