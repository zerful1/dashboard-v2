import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "../src/app";
import { T } from "../src/config";
import { pool } from "../src/db/pool";
import { findUserByEmail } from "../src/repositories/users";
import { addLiftGoal, deleteGoal, listGoals, liftPoints, putBackGoal, setWeightGoal, weightPoints } from "../src/repositories/goals";

const app = createApp();
const alice = { email: "alice@example.com", password: "correct-horse-9" };
const bob = { email: "bob@example.com", password: "correct-horse-9" };

async function signedIn(who: typeof alice) {
  const agent = request.agent(app);
  await agent.post("/api/auth/register").send(who);
  return { agent, id: (await findUserByEmail(who.email))!.id };
}

describe("goals repository", () => {
  it("keeps one weight goal, recording the average of the week up to the newest weigh-in as its start", async () => {
    const { agent, id } = await signedIn(alice);
    await agent.post("/api/weight").send({ date: "2026-09-20", weight_kg: 80 });
    await agent.post("/api/weight").send({ date: "2026-09-23", weight_kg: 79.4 });
    await agent.post("/api/weight").send({ date: "2026-09-29", weight_kg: 78.9 });
    await setWeightGoal(id, 75);
    const g = await setWeightGoal(id, 74);
    // 79.15, to the one decimal the screens give an average.
    expect(g).toMatchObject({ kind: "weight", exercise_name: null, target_kg: 74, start_kg: 79.2 });
    expect(await listGoals(id)).toHaveLength(1);
  });

  it("starts from the week up to today, which is the average the goal is judged by", async () => {
    const { agent, id } = await signedIn(alice);
    for (const [date, weight_kg] of [["2026-09-20", 84], ["2026-09-24", 82], ["2026-09-26", 81]] as const) {
      await agent.post("/api/weight").send({ date, weight_kg });
    }
    expect(await setWeightGoal(id, 75, "2026-09-30")).toMatchObject({ start_kg: 81.5 });
    expect(await setWeightGoal(id, 75, "2026-10-01")).toMatchObject({ start_kg: 81 });
    // With none in that week, the week up to the newest.
    expect(await setWeightGoal(id, 75, "2026-11-01")).toMatchObject({ start_kg: 82.3 });
  });

  it("starts a lift goal from the best of the weeks it is judged by, not from one long lost", async () => {
    const { agent, id } = await signedIn(alice);
    for (const [date, kg] of [["2026-01-10", 120], ["2026-09-01", 95], ["2026-09-20", 100]] as const) {
      await agent.post("/api/workouts/sets").send({ date, day_type: 2, exercise_name: "Row", set_number: 1, weight_kg: kg, reps: 5, is_bodyweight: false });
    }
    expect(await addLiftGoal(id, "Row", 110, "2026-09-30")).toMatchObject({ start_kg: 100 });
    await pool.query(`DELETE FROM ${T.goals} WHERE user_id = $1`, [id]);
    // Nothing lately: the old best is all there is to go by.
    expect(await addLiftGoal(id, "Row", 130, "2027-06-01")).toMatchObject({ start_kg: 120 });
  });

  it("starts a lift goal from the heaviest set ever, replaces its target, and refuses a sixth", async () => {
    const { agent, id } = await signedIn(alice);
    for (const [date, kg] of [["2026-08-01", 60], ["2026-09-01", 66]] as const) {
      await agent.post("/api/workouts/sets").send({ date, day_type: 2, exercise_name: "Lat Pulldown", set_number: 1, weight_kg: kg, reps: 8, is_bodyweight: false });
    }
    expect(await addLiftGoal(id, "Lat Pulldown", 75)).toMatchObject({ kind: "lift", start_kg: 66, target_kg: 75 });
    const first = (await listGoals(id))[0]!;
    expect(await addLiftGoal(id, "Lat Pulldown", 80)).toMatchObject({ id: first.id, start_kg: 66, target_kg: 80 });
    for (const name of ["A", "B", "C", "D"]) await addLiftGoal(id, name, 50);
    expect(await addLiftGoal(id, "E", 50)).toBe("full");
    // All five taken, one of them can still be changed.
    expect(await addLiftGoal(id, "Lat Pulldown", 82.5)).toMatchObject({ target_kg: 82.5 });
    expect(await listGoals(id)).toHaveLength(5);
  });

  it("reads projection points: weigh-ins, and each date's heaviest set", async () => {
    const { agent, id } = await signedIn(alice);
    await agent.post("/api/weight").send({ date: "2026-09-29", weight_kg: 79.1 });
    await agent.post("/api/weight").send({ date: "2026-07-01", weight_kg: 81 });
    const set = (date: string, kg: number, n: number) => agent.post("/api/workouts/sets")
      .send({ date, day_type: 2, exercise_name: "Row", set_number: n, weight_kg: kg, reps: 8, is_bodyweight: false });
    await set("2026-09-01", 50, 1); await set("2026-09-01", 55, 2); await set("2026-09-08", 57.5, 1);
    // Added weight on a bodyweight set is not a weight lifted.
    await agent.post("/api/workouts/sets")
      .send({ date: "2026-09-08", day_type: 2, exercise_name: "Row", set_number: 2, weight_kg: 90, reps: 8, is_bodyweight: true });
    expect(await addLiftGoal(id, "Row", 75)).toMatchObject({ start_kg: 57.5 });
    expect(await weightPoints(id, "2026-08-05", "2026-09-30")).toEqual([{ date: "2026-09-29", value: 79.1 }]);
    expect(await liftPoints(id, "Row", "2026-07-08", "2026-09-30")).toEqual([
      { date: "2026-09-01", value: 55 }, { date: "2026-09-08", value: 57.5 },
    ]);
  });
});

describe("goals ownership scoping", () => {
  // Each of these reads or writes another table on the way to the goal, and none would have shown a missing user_id.
  it("starts, counts and measures a goal from the user's own figures alone", async () => {
    const a = await signedIn(alice);
    const b = await signedIn(bob);
    const row = (kg: number) => ({ date: "2026-09-20", day_type: 2, exercise_name: "Row", set_number: 1, weight_kg: kg, reps: 5, is_bodyweight: false });
    // Bob is heavier, stronger, weighed in later, has a weight goal waiting for a start, and all five lift goals.
    await setWeightGoal(b.id, 95);
    await a.agent.post("/api/weight").send({ date: "2026-09-25", weight_kg: 80 });
    expect((await listGoals(b.id))[0]!.start_kg).toBeNull();
    await b.agent.post("/api/weight").send({ date: "2026-09-26", weight_kg: 100 });
    await b.agent.post("/api/weight").send({ date: "2026-10-30", weight_kg: 98 });
    await a.agent.post("/api/workouts/sets").send(row(60));
    await b.agent.post("/api/workouts/sets").send(row(140));
    for (const name of ["A", "B", "C", "D", "E"]) await addLiftGoal(b.id, name, 150, "2026-09-30");

    expect(await setWeightGoal(a.id, 75, "2026-09-30")).toMatchObject({ start_kg: 80 });
    // None in this week, so the week up to the user's own newest.
    expect(await setWeightGoal(a.id, 75, "2027-01-30")).toMatchObject({ start_kg: 80 });
    const goal = await addLiftGoal(a.id, "Row", 70, "2026-09-30");
    if (goal === "full") throw new Error("counted another user's goals");
    expect(goal).toMatchObject({ user_id: a.id, start_kg: 60 });
    expect(await liftPoints(a.id, "Row", "2026-08-01", "2026-09-30")).toEqual([{ date: "2026-09-20", value: 60 }]);
    expect(await deleteGoal(a.id, goal.id)).toBe(true);
    expect(await putBackGoal(a.id, goal)).toMatchObject({ user_id: a.id, target_kg: 70 });
  });

  it("never lists, deletes or reads points from another user's data", async () => {
    const a = await signedIn(alice);
    const b = await signedIn(bob);
    await a.agent.post("/api/weight").send({ date: "2026-09-29", weight_kg: 79 });
    const goal = await setWeightGoal(a.id, 75);

    expect(await listGoals(b.id)).toEqual([]);
    expect(await deleteGoal(b.id, goal.id)).toBe(false);
    // Put back by someone else, it is theirs, and this one is untouched.
    expect(await putBackGoal(b.id, { ...goal, target_kg: 70 })).toMatchObject({ user_id: b.id, target_kg: 70 });
    expect((await listGoals(a.id)).map((g) => g.target_kg)).toEqual([75]);
    expect(await weightPoints(b.id, "2026-08-01", "2026-09-30")).toEqual([]);
    // Positive complement: the owner can delete it.
    expect(await deleteGoal(a.id, goal.id)).toBe(true);
  });
});
