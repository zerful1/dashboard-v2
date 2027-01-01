import { describe, it, expect } from "vitest";
import { liftDetail, liftProgress, sessionBests, type LiftSetRow } from "../src";

// 2026-10-06 is a Tuesday; recent = 08-26..10-06, prior = 2026-02-25..08-25, "old" = last session on or before 08-11.
const TODAY = "2026-10-06";

const set = (name: string, date: string, weight: number, reps: number, over: Partial<LiftSetRow> = {}): LiftSetRow => ({
  session_id: `${name}-${date}`,
  date,
  day_name: "Pull",
  exercise_name: name,
  set_number: 1,
  weight_kg: weight,
  reps,
  reps_left: null,
  reps_right: null,
  is_bodyweight: false,
  ...over,
});
const bw = (name: string, date: string, reps: number, over: Partial<LiftSetRow> = {}) =>
  set(name, date, 0, reps, { is_bodyweight: true, ...over });
const status = (rows: LiftSetRow[]) => liftProgress(rows, TODAY)[0]!;

describe("sessionBests", () => {
  it("values a weighted lift by Epley over its weighted sets only", () => {
    const r = sessionBests([
      set("Pull Up", "2026-09-01", 10, 8),
      bw("Pull Up", "2026-09-01", 15, { set_number: 2 }),
      bw("Pull Up", "2026-09-08", 12),
    ]);
    expect(r.bodyweightOnly).toBe(false);
    // Bodyweight sets are no 0 kg best, and a session of only bodyweight sets has no value at all.
    expect(r.sessions).toHaveLength(1);
    expect(r.sessions[0]!.value).toBeCloseTo(10 * (1 + 8 / 30));
  });

  it("values a bodyweight-only lift by reps, the lower side of a single-sided set", () => {
    const r = sessionBests([bw("Dips", "2026-09-01", 8, { reps_left: 8, reps_right: 10 })]);
    expect(r.bodyweightOnly).toBe(true);
    expect(r.sessions[0]).toMatchObject({ value: 8, best: { reps_left: 8, reps_right: 10 } });
  });

  it("counts any rep count, and orders sessions oldest first", () => {
    const r = sessionBests([set("Face Pull", "2026-09-08", 20, 15), set("Face Pull", "2026-09-01", 20, 12)]);
    expect(r.sessions.map((s) => s.date)).toEqual(["2026-09-01", "2026-09-08"]);
    expect(r.sessions[1]!.value).toBeCloseTo(20 * 1.5);
  });
});

describe("liftProgress", () => {
  it("counts the 42nd day back as prior and the 41st as recent", () => {
    // If 08-25 counted as recent there would be no prior, and the lift would be "new".
    expect(status([set("Row", "2026-08-25", 100, 5), set("Row", "2026-08-26", 104, 5)]).status).toBe("moving");
  });

  it("folds a lift away at 56 days, not at 55", () => {
    expect(status([set("Row", "2026-08-11", 100, 5)])).toMatchObject({ status: "old", lastDate: "2026-08-11" });
    expect(status([set("Row", "2026-08-12", 100, 5)]).status).toBe("stalled");
  });

  it("calls a lift new when nothing falls in the prior window", () => {
    expect(status([set("Row", "2026-09-01", 60, 8), set("Row", "2026-09-08", 62.5, 8)]).status).toBe("new");
  });

  it("reports the rise over prior as a fraction", () => {
    const p = status([set("Row", "2026-07-01", 100, 5), set("Row", "2026-09-15", 104, 5)]);
    expect(p.status).toBe("moving");
    expect(p.change).toBeCloseTo(0.04);
  });

  it("is not moving on a tie, and counts weeks since the best was first reached", () => {
    const p = status([
      set("Row", "2026-07-28", 100, 5),
      set("Row", "2026-08-18", 100, 5),
      set("Row", "2026-09-15", 100, 5),
    ]);
    expect(p.status).toBe("stalled");
    expect(p.best?.date).toBe("2026-07-28");
    expect(p.weeksSinceBest).toBe(10);
  });

  it("goes back at exactly 95% of the span best over the last three sessions", () => {
    const rows = (r: number) => [bw("Dips", "2026-06-01", 40), bw("Dips", "2026-09-01", r), bw("Dips", "2026-09-15", r), bw("Dips", "2026-10-01", r)];
    const back = status(rows(38));
    expect(back.status).toBe("back");
    expect(back.change).toBeCloseTo(-0.05);
    expect(status(rows(39)).status).toBe("stalled");
  });

  it("needs three sessions in the span to go back", () => {
    expect(status([bw("Dips", "2026-06-01", 40), bw("Dips", "2026-09-01", 30)]).status).toBe("stalled");
  });

  // Going up in weight costs reps, so the estimate dips while the lift climbs. Insights counts this as a record.
  it("is moving when the weight goes up and the reps come down", () => {
    const p = status([set("Row", "2026-07-01", 42, 11), set("Row", "2026-09-15", 44, 8), set("Row", "2026-09-22", 44, 8)]);
    expect(p).toMatchObject({ status: "moving", best: { weight_kg: 44, reps: 8, date: "2026-09-15" } });
    expect(p.change).toBeCloseTo(2 / 42);
  });

  it("shows the set that last went past the rest, by its weight or by its estimate", () => {
    const best = (...rows: LiftSetRow[]) => {
      const b = status(rows).best!;
      return [b.weight_kg, b.reps];
    };
    const heavy = set("Row", "2026-07-01", 100, 1);
    expect(best(heavy, set("Row", "2026-09-15", 90, 10))).toEqual([90, 10]);
    expect(best(heavy, set("Row", "2026-09-15", 90, 10), set("Row", "2026-09-22", 102.5, 2))).toEqual([102.5, 2]);
    expect(best(heavy, set("Row", "2026-09-15", 90, 10), set("Row", "2026-09-22", 95, 3))).toEqual([90, 10]);
    // One session that does both is named by its weight, as in Insights.
    expect(best(heavy, set("Row", "2026-09-15", 90, 12), set("Row", "2026-09-15", 105, 1, { set_number: 2 }))).toEqual([105, 1]);
  });

  it("still goes back when the reps are lost at the same weight", () => {
    const p = status([
      set("Row", "2026-07-01", 42, 11), set("Row", "2026-09-08", 42, 6), set("Row", "2026-09-15", 42, 5), set("Row", "2026-09-22", 42, 5),
    ]);
    expect(p.status).toBe("back");
    expect(p.change).toBeCloseTo((42 * 1.2) / (42 * (1 + 11 / 30)) - 1);
  });

  it("goes by the reps of a lift with no weight on it, bodyweight or not", () => {
    const p = status([set("Leg Raise", "2026-07-01", 0, 10), set("Leg Raise", "2026-09-08", 0, 10), set("Leg Raise", "2026-09-15", 0, 10)]);
    expect(p).toMatchObject({ status: "stalled", best: { reps: 10, date: "2026-07-01" }, change: null });
    expect(status([set("Leg Raise", "2026-07-01", 0, 10), set("Leg Raise", "2026-09-15", 0, 12)]).change).toBeCloseTo(0.2);
  });

  it("gives the first weight on a lift in kg: there is nothing to take a share of", () => {
    expect(status([set("Leg Raise", "2026-07-01", 0, 10), set("Leg Raise", "2026-09-15", 5, 10)])).toMatchObject({
      status: "moving", change: null, addedKg: 5,
    });
    // Three unloaded sessions in the span, and the weight all before it.
    const p = status([set("Leg Raise", "2025-07-01", 5, 10), ...["2026-09-01", "2026-09-08", "2026-09-15"].map((d) => set("Leg Raise", d, 0, 10))]);
    expect(p).toMatchObject({ status: "new", change: null });
  });

  it("lists every lift, the most recently trained first", () => {
    const rows = [set("Row", "2026-09-01", 60, 8), set("Squat", "2026-10-01", 100, 5), set("Row", "2026-09-08", 60, 8)];
    expect(liftProgress(rows, TODAY).map((p) => p.name)).toEqual(["Squat", "Row"]);
  });
});

describe("liftDetail", () => {
  it("shows the all-time best only when it beats the span", () => {
    const withOld = liftDetail("Row", [set("Row", "2025-03-14", 100, 5), set("Row", "2026-09-01", 70, 8), set("Row", "2026-10-02", 75, 8)], TODAY)!;
    expect(withOld.progress.best).toMatchObject({ date: "2026-10-02", weight_kg: 75 });
    expect(withOld.allTime).toMatchObject({ date: "2025-03-14", weight_kg: 100 });
    const within = liftDetail("Row", [set("Row", "2026-09-01", 70, 8), set("Row", "2026-10-02", 75, 8)], TODAY)!;
    expect(within.allTime).toBeNull();
    // Equalled since, or beaten since by the estimate if not by the weight: the span's best is the one to show.
    const since = (kg: number, reps: number) => liftDetail("Row", [set("Row", "2025-03-14", 100, 5), set("Row", "2026-09-01", kg, reps)], TODAY)!.allTime;
    expect(since(100, 5)).toBeNull();
    expect(since(95, 10)).toBeNull();
    expect(since(95, 5)).toMatchObject({ weight_kg: 100 });
  });

  it("charts one point per date in the span, white where it sets a new best", () => {
    const d = liftDetail("Row", [
      set("Row", "2025-03-14", 100, 5),
      set("Row", "2026-09-01", 70, 8),
      set("Row", "2026-09-08", 72.5, 8),
      set("Row", "2026-09-15", 70, 8),
      set("Row", "2026-09-22", 75, 8),
    ], TODAY)!;
    expect(d.points.map((p) => [p.date, p.isBest])).toEqual([
      ["2026-09-01", true],
      ["2026-09-08", true],
      ["2026-09-15", false],
      ["2026-09-22", true],
    ]);
    expect(d.points[0]!.value).toBe(70);
    expect(d.chartAll).toBe(false);
  });

  // An Epley estimate plotted 19.3 × 8 at 24.4, above anything lifted.
  it("charts the heaviest weight lifted in each session, not an estimate", () => {
    const d = liftDetail("Cuffed Tricep Extension", [
      set("Cuffed Tricep Extension", "2026-09-29", 19.3, 8, { set_number: 1 }),
      set("Cuffed Tricep Extension", "2026-10-02", 20, 3, { set_number: 1 }),
      set("Cuffed Tricep Extension", "2026-10-02", 19.3, 8, { set_number: 2 }),
      set("Cuffed Tricep Extension", "2026-10-02", 0, 12, { set_number: 3, is_bodyweight: true }),
    ], TODAY)!;
    expect(d.points.map((p) => [p.date, p.value])).toEqual([
      ["2026-09-29", 19.3],
      ["2026-10-02", 20],
    ]);
    // 19.3 × 8 is worth more by the estimate, but 20 kg had never been lifted: the later of the two is the best.
    expect(d.progress.best).toMatchObject({ weight_kg: 20, reps: 3 });
  });

  it("charts reps for a bodyweight-only lift", () => {
    const d = liftDetail("Dip", [bw("Dip", "2026-09-29", 10), bw("Dip", "2026-10-02", 12)], TODAY)!;
    expect(d.points.map((p) => p.value)).toEqual([10, 12]);
  });

  // Most production lifts are v1-era, with nothing in the span.
  it("charts the whole history of a lift with nothing in the span", () => {
    const d = liftDetail("Row", [
      set("Row", "2025-03-14", 100, 5),
      set("Row", "2025-04-01", 90, 5),
      set("Row", "2025-05-01", 105, 5),
    ], TODAY)!;
    expect(d.chartAll).toBe(true);
    expect(d.points.map((p) => [p.date, p.isBest])).toEqual([
      ["2025-03-14", true],
      ["2025-04-01", false],
      ["2025-05-01", true],
    ]);
  });

  it("keeps a quarter of a kilo: 61.25 was drawn as 61.3", () => {
    expect(liftDetail("Row", [set("Row", "2026-09-01", 61.25, 8)], TODAY)!.points[0]!.value).toBe(61.25);
  });

  it("keeps the higher of two sessions on one date as its point, and lists both sessions", () => {
    // The higher session first: a last-wins point would keep 70 kg and fail.
    const d = liftDetail("Row", [
      set("Row", "2026-09-01", 80, 8, { session_id: "b" }),
      set("Row", "2026-09-01", 70, 8, { session_id: "a" }),
    ], TODAY)!;
    expect(d.points).toHaveLength(1);
    expect(d.points[0]!.value).toBe(80);
    expect(d.sessions.map((s) => s.session_id).sort()).toEqual(["a", "b"]);
  });

  it("lists every session newest first, its sets in order", () => {
    const d = liftDetail("Row", [
      set("Row", "2026-09-01", 70, 8, { set_number: 2 }),
      set("Row", "2026-09-01", 70, 9, { set_number: 1 }),
      set("Row", "2026-09-08", 72.5, 8),
    ], TODAY)!;
    expect(d.sessions.map((s) => s.date)).toEqual(["2026-09-08", "2026-09-01"]);
    expect(d.sessions[1]!.sets.map((s) => s.set_number)).toEqual([1, 2]);
  });

  // The bar under the line is the reps of the very set the line plots.
  it("carries each day's plotted set: the heaviest, and on a tie in weight the most reps", () => {
    const d = liftDetail("Row", [
      set("Row", "2026-09-01", 70, 10, { set_number: 1 }),
      set("Row", "2026-09-01", 75, 6, { set_number: 2 }),
      set("Row", "2026-09-01", 75, 8, { set_number: 3, reps_left: 8, reps_right: 9 }),
      set("Row", "2026-09-01", 75, 7, { set_number: 4 }),
    ], TODAY)!;
    expect(d.points).toHaveLength(1);
    expect(d.points[0]!.value).toBe(75);
    expect(d.points[0]!.set).toEqual({
      date: "2026-09-01", weight_kg: 75, reps: 8, reps_left: 8, reps_right: 9, is_bodyweight: false,
    });
  });

  // The user's ask: progress "even if it's by a rep" must not draw as a plateau.
  it("marks a new high for more reps at the top weight, not for more reps at a lighter one", () => {
    const d = liftDetail("Row", [
      set("Row", "2026-09-01", 60, 8),
      set("Row", "2026-09-08", 60, 9),
      set("Row", "2026-09-15", 62.5, 6),
      set("Row", "2026-09-22", 60, 12),
      set("Row", "2026-09-29", 62.5, 6),
      set("Row", "2026-10-02", 62.5, 7),
    ], TODAY)!;
    expect(d.points.map((p) => [p.date, p.isBest])).toEqual([
      ["2026-09-01", true],
      ["2026-09-08", true],
      ["2026-09-15", true],
      ["2026-09-22", false],
      ["2026-09-29", false],
      ["2026-10-02", true],
    ]);
  });

  it("is null for a lift with no sets", () => {
    expect(liftDetail("Row", [], TODAY)).toBeNull();
  });
});

describe("a bodyweight lift with weight added", () => {
  const plus = (date: string, added: number, reps: number, over: Partial<LiftSetRow> = {}) =>
    bw("Pull Up", date, reps, { weight_kg: added, ...over });

  it("takes the most added weight as a session's best, then the most reps at it", () => {
    const r = sessionBests([
      plus("2026-09-01", 0, 15),
      plus("2026-09-01", 10, 5, { set_number: 2 }),
      plus("2026-09-01", 10, 6, { set_number: 3 }),
    ]);
    expect(r.bodyweightOnly).toBe(true);
    expect(r.sessions[0]!.best).toMatchObject({ weight_kg: 10, reps: 6 });
  });

  it("is moving, by the kg added, when weight goes on and the reps fall", () => {
    const p = status([plus("2026-07-01", 0, 12), plus("2026-09-15", 10, 5), plus("2026-09-22", 10, 5), plus("2026-09-29", 10, 5)]);
    expect(p).toMatchObject({ status: "moving", change: null, addedKg: 10, best: { weight_kg: 10, reps: 5 } });
  });

  it("is moving by reps at the same added weight", () => {
    const p = status([plus("2026-07-01", 10, 5), plus("2026-09-15", 10, 6)]);
    expect(p.status).toBe("moving");
    expect(p.change).toBeCloseTo(0.2);
    expect(p.addedKg).toBeUndefined();
  });

  it("goes back when the weight comes off and the reps do not rise, and not when they do", () => {
    const then = (added: number, reps: number) =>
      status([plus("2026-07-01", 10, 8), plus("2026-09-15", added, reps), plus("2026-09-22", added, reps), plus("2026-09-29", added, reps)]);
    expect(then(0, 8)).toMatchObject({ status: "back", change: null, addedKg: -10 });
    expect(then(0, 14).status).toBe("stalled");
  });

  it("charts the added kg from plain bodyweight up, each heavier day a new high", () => {
    const d = liftDetail("Pull Up", [plus("2026-09-01", 0, 12), plus("2026-09-08", 10, 5), plus("2026-09-15", 0, 14), plus("2026-09-22", 10, 6)], TODAY)!;
    expect(d).toMatchObject({ bodyweightOnly: true, addedWeight: true });
    expect(d.points.map((p) => [p.value, p.set.reps, p.isBest])).toEqual([[0, 12, true], [10, 5, true], [0, 14, false], [10, 6, true]]);
  });

  it("charts reps while the added weight is all before the span", () => {
    const d = liftDetail("Pull Up", [plus("2025-03-01", 10, 5), plus("2026-09-01", 0, 12), plus("2026-09-08", 0, 13)], TODAY)!;
    expect(d.addedWeight).toBe(false);
    expect(d.points.map((p) => p.value)).toEqual([12, 13]);
    expect(d.allTime).toMatchObject({ weight_kg: 10, reps: 5 });
  });

  it("leaves bodyweight sets out once the lift has ordinary weighted ones, added weight or not", () => {
    const r = sessionBests([set("Pull Up", "2026-09-01", 10, 8), plus("2026-09-08", 20, 8)]);
    expect(r.sessions.map((s) => s.date)).toEqual(["2026-09-01"]);
  });

  // Plain bodyweight's figures, written out: nothing about them may move.
  it("leaves a lift with nothing added exactly as it was", () => {
    const d = liftDetail("Dips", [
      bw("Dips", "2026-07-01", 10), bw("Dips", "2026-09-15", 12), bw("Dips", "2026-09-22", 11),
    ], TODAY)!;
    const best = { date: "2026-09-15", weight_kg: 0, reps: 12, reps_left: null, reps_right: null, is_bodyweight: true };
    expect(d.progress).toStrictEqual({
      name: "Dips", status: "moving", best, change: 0.2, weeksSinceBest: null, lastDate: "2026-09-22", days: ["Pull"],
    });
    expect(d).toMatchObject({ addedWeight: false, allTime: null });
    expect(d.points.map((p) => [p.value, p.isBest])).toEqual([[10, true], [12, true], [11, false]]);
  });
});

describe("a lift's training days", () => {
  const on = (date: string, day_name: string) => set("Row", date, 60, 8, { day_name });

  it("are the stored names it was logged under in the last 32 weeks", () => {
    // 2026-02-25 is the span's first day.
    expect(status([on("2026-02-24", "Upper A"), on("2026-02-25", "Upper"), on("2026-09-01", "Pull"), on("2026-09-08", "Pull")]).days).toEqual(["Pull", "Upper"]);
  });

  it("are none for a lift last done before that", () => {
    expect(status([on("2025-09-01", "Pull")]).days).toEqual([]);
  });
});
