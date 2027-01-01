import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "../src/app";
import { pool } from "../src/db/pool";
import { T } from "../src/config";
import { addExercise, listExercises } from "../src/repositories/exercises";
import { findUserByEmail } from "../src/repositories/users";

const app = createApp();
const alice = { email: "alice@example.com", password: "correct-horse-9" };
const bob = { email: "bob@example.com", password: "correct-horse-9" };

type Agent = ReturnType<typeof request.agent>;

async function signedIn(creds: typeof alice): Promise<Agent> {
  const agent = request.agent(app);
  await agent.post("/api/auth/register").send(creds);
  return agent;
}

/** A session with one set, so the cascade has history to rewrite. */
async function logOneSet(agent: Agent, name: string, dayType = 1) {
  await agent
    .post("/api/workouts/sets")
    .send({
      date: "2026-08-16",
      day_type: dayType,
      exercise_name: name,
      set_number: 1,
      weight_kg: 80,
      reps: 8,
      is_bodyweight: false,
    })
    .expect(201);
}

describe("exercise rename cascade", () => {
  it("rewrites the template AND historical sets together", async () => {
    const agent = await signedIn(alice);
    await agent.post("/api/exercises").send({ day_type: 1, exercise_name: "Bench" }).expect(201);
    await logOneSet(agent, "Bench");

    const res = await agent
      .post("/api/exercises/rename")
      .send({ old_name: "Bench", day_type: 1, new_name: "Bench Press" })
      .expect(200);

    expect(res.body.exercisesUpdated).toBe(1);
    expect(res.body.setsUpdated).toBe(1);

    const userId = (await findUserByEmail(alice.email))!.id;
    const { rows } = await pool.query(
      `SELECT DISTINCT exercise_name FROM ${T.workoutSets} WHERE user_id = $1`,
      [userId],
    );
    expect(rows).toEqual([{ exercise_name: "Bench Press" }]);
  });

  it("renames the exercise on EVERY day it appears", async () => {
    const agent = await signedIn(alice);
    await agent.post("/api/exercises").send({ day_type: 1, exercise_name: "Bench" }).expect(201);
    await agent.post("/api/exercises").send({ day_type: 2, exercise_name: "Bench" }).expect(201);

    // Matching by name, not id, is what carries the rename to the day-2 row.
    const res = await agent
      .post("/api/exercises/rename")
      .send({ old_name: "Bench", day_type: 1, new_name: "Bench Press" })
      .expect(200);

    expect(res.body.exercisesUpdated).toBe(2);
    const userId = (await findUserByEmail(alice.email))!.id;
    expect((await listExercises(userId, 2))[0]!.exercise_name).toBe("Bench Press");
  });

  it("rejects a rename colliding with another exercise on the SAME day", async () => {
    const agent = await signedIn(alice);
    await agent.post("/api/exercises").send({ day_type: 1, exercise_name: "Bench" }).expect(201);
    await agent.post("/api/exercises").send({ day_type: 1, exercise_name: "Squat" }).expect(201);

    await agent
      .post("/api/exercises/rename")
      .send({ old_name: "Bench", day_type: 1, new_name: "Squat" })
      .expect(409);
  });

  it("merges onto a name from another day, adopting its exact casing", async () => {
    const agent = await signedIn(alice);
    await agent.post("/api/exercises").send({ day_type: 1, exercise_name: "Bench" }).expect(201);
    await agent
      .post("/api/exercises")
      .send({ day_type: 2, exercise_name: "Bench Press" })
      .expect(201);

    // Requesting lowercase must still adopt "Bench Press", or the merge creates a case-variant split.
    const res = await agent
      .post("/api/exercises/rename")
      .send({ old_name: "Bench", day_type: 1, new_name: "bench press" })
      .expect(200);

    expect(res.body.merged).toBe(true);
    expect(res.body.finalName).toBe("Bench Press");

    const userId = (await findUserByEmail(alice.email))!.id;
    expect((await listExercises(userId, 1))[0]!.exercise_name).toBe("Bench Press");
  });

  it("leaves sets belonging to a different exercise alone", async () => {
    const agent = await signedIn(alice);
    await agent.post("/api/exercises").send({ day_type: 1, exercise_name: "Bench" }).expect(201);
    await logOneSet(agent, "Bench");
    await agent
      .post("/api/workouts/sets")
      .send({
        date: "2026-08-16",
        day_type: 1,
        exercise_name: "Squat",
        set_number: 1,
        weight_kg: 100,
        reps: 5,
        is_bodyweight: false,
      })
      .expect(201);

    await agent
      .post("/api/exercises/rename")
      .send({ old_name: "Bench", day_type: 1, new_name: "Bench Press" })
      .expect(200);

    const userId = (await findUserByEmail(alice.email))!.id;
    const { rows } = await pool.query(
      `SELECT exercise_name FROM ${T.workoutSets} WHERE user_id = $1 ORDER BY exercise_name`,
      [userId],
    );
    expect(rows.map((r) => r.exercise_name)).toEqual(["Bench Press", "Squat"]);
  });

  it("rewrites history even when the template row is already gone", async () => {
    // An exercise dropped from the template still owns months of sets, and a rename must still reach them.
    const agent = await signedIn(alice);
    await logOneSet(agent, "Bench");

    const res = await agent
      .post("/api/exercises/rename")
      .send({ old_name: "Bench", day_type: 1, new_name: "Bench Press" })
      .expect(200);

    expect(res.body.exercisesUpdated).toBe(0);
    expect(res.body.setsUpdated).toBe(1);
  });
});

// A lift goal matches its exercise by name, so a rename that left it behind cut it off from its history.
describe("rename carries lift goals", () => {
  it("moves a lift goal to the new name", async () => {
    const agent = await signedIn(alice);
    await agent.post("/api/exercises").send({ day_type: 1, exercise_name: "Lat Pulldown" }).expect(201);
    await logOneSet(agent, "Lat Pulldown");
    await agent.post("/api/goals/lifts").send({ exercise_name: "Lat Pulldown", target_kg: 75 }).expect(201);

    await agent.post("/api/exercises/rename")
      .send({ old_name: "Lat Pulldown", day_type: 1, new_name: "Lat Pull Down" })
      .expect(200);

    const goals = (await agent.get("/api/goals").expect(200)).body;
    expect(goals.map((g: { exercise_name: string }) => g.exercise_name)).toEqual(["Lat Pull Down"]);
  });

  it("keeps the goal already on the new name when two exercises merge", async () => {
    const agent = await signedIn(alice);
    await agent.post("/api/exercises").send({ day_type: 1, exercise_name: "Row" }).expect(201);
    await agent.post("/api/exercises").send({ day_type: 2, exercise_name: "Seated Row" }).expect(201);
    await agent.post("/api/goals/lifts").send({ exercise_name: "Row", target_kg: 60 }).expect(201);
    await agent.post("/api/goals/lifts").send({ exercise_name: "Seated Row", target_kg: 70 }).expect(201);

    await agent.post("/api/exercises/rename")
      .send({ old_name: "Row", day_type: 1, new_name: "Seated Row" })
      .expect(200);

    const goals = (await agent.get("/api/goals").expect(200)).body;
    expect(goals.map((g: { exercise_name: string; target_kg: number }) => [g.exercise_name, g.target_kg])).toEqual([
      ["Seated Row", 70],
    ]);
  });
});

describe("rename ownership scoping", () => {
  // It writes to five tables by the lift's name, and two accounts often share those.
  it.each([["a rename", ["Bench"]], ["a merge", ["Bench", "Bench Press"]]] as const)("%s leaves another user's rows of the same names alone", async (_how, names) => {
    const [mine, theirs] = [await signedIn(alice), await signedIn(bob)];
    for (const agent of [mine, theirs]) {
      for (const [i, name] of names.entries()) {
        await agent.post("/api/exercises").send({ day_type: i + 1, exercise_name: name }).expect(201);
        await agent.post("/api/workouts/sets")
          .send({ date: `2026-08-1${i}`, day_type: i + 1, exercise_name: name, set_number: 1, weight_kg: 80, reps: 8, is_bodyweight: false }).expect(201);
        await agent.post("/api/goals/lifts").send({ exercise_name: name, target_kg: 100 + i }).expect(201);
        await agent.put("/api/exercises/notes").send({ exercise_name: name, note: `Seat ${i}` }).expect(204);
        await agent.put("/api/exercises/muscles").send({ exercise_name: name, works: { main: ["triceps"], also: [] } }).expect(204);
        // A day since taken out of the split can hold both names.
        await addExercise((await findUserByEmail(agent === mine ? alice.email : bob.email))!.id, 9, name);
      }
    }
    const rows = async (email: string) => {
      const { id } = (await findUserByEmail(email))!;
      const all: { exercise_name: string }[][] = [];
      for (const table of [T.exercises, T.workoutSets, T.goals, T.exerciseNotes, T.exerciseMuscles]) {
        all.push((await pool.query<{ exercise_name: string }>(`SELECT * FROM ${table} WHERE user_id = $1 ORDER BY exercise_name`, [id])).rows);
      }
      return all;
    };
    const before = await rows(bob.email);
    // Each table holds what a filter left out would change.
    expect(before.map((r) => r.length / names.length)).toEqual([2, 1, 1, 1, 1]);
    await mine.post("/api/exercises/rename").send({ old_name: "Bench", day_type: 1, new_name: "Bench Press" }).expect(200);
    expect(await rows(bob.email)).toEqual(before);
    expect((await rows(alice.email)).flat().map((r) => r.exercise_name)).not.toContain("Bench");
  });

  it("never renames another user's exercises, sets or answers", async () => {
    const aliceAgent = await signedIn(alice);
    const bobAgent = await signedIn(bob);
    const aliceId = (await findUserByEmail(alice.email))!.id;

    await addExercise(aliceId, 1, "Bench");
    await aliceAgent.put("/api/exercises/muscles").send({ exercise_name: "Bench", works: { main: ["abs"], also: [] } }).expect(204);

    // Bob renames "Bench" — he has none, so nothing should change anywhere.
    const res = await bobAgent
      .post("/api/exercises/rename")
      .send({ old_name: "Bench", day_type: 1, new_name: "Bench Press" })
      .expect(200);
    expect(res.body.exercisesUpdated).toBe(0);

    expect((await listExercises(aliceId, 1))[0]!.exercise_name).toBe("Bench");
    expect((await aliceAgent.get("/api/exercises/muscles").expect(200)).body).toMatchObject([{ exercise_name: "Bench", main: ["abs"] }]);
  });
});

describe("rename across days and history", () => {
  const add = (agent: Agent, day_type: number, exercise_name: string) =>
    agent.post("/api/exercises").send({ day_type, exercise_name }).expect(201);
  const rename = (agent: Agent, old_name: string, new_name: string) =>
    agent.post("/api/exercises/rename").send({ old_name, day_type: 1, new_name });

  it("refuses, naming the day, when another training day would list the name twice", async () => {
    const agent = await signedIn(alice);
    await add(agent, 1, "Curl");
    await add(agent, 2, "Curl");
    await add(agent, 2, "Hammer");

    const res = await rename(agent, "Curl", "Hammer").expect(409);

    expect(res.body.message).toMatch(/^Pull already has/);
    const userId = (await findUserByEmail(alice.email))!.id;
    expect((await listExercises(userId, 2)).map((e) => e.exercise_name)).toEqual(["Curl", "Hammer"]);
  });

  it("drops the second row on a day taken out of the split instead of refusing", async () => {
    const agent = await signedIn(alice);
    // The default split has days 1 to 5, so day 9 is one that was removed.
    await add(agent, 1, "Curl");
    await add(agent, 9, "Curl");
    await add(agent, 9, "Hammer");

    await rename(agent, "Curl", "Hammer").expect(200);

    const userId = (await findUserByEmail(alice.email))!.id;
    expect((await listExercises(userId, 9)).map((e) => e.exercise_name)).toEqual(["Hammer"]);
    expect((await listExercises(userId, 1)).map((e) => e.exercise_name)).toEqual(["Hammer"]);
  });

  it("takes the spelling of a name only logged sets hold, and reports the merge", async () => {
    const agent = await signedIn(alice);
    await logOneSet(agent, "Bench Press", 2);
    await add(agent, 1, "Flat Press");

    const res = await rename(agent, "Flat Press", "bench press").expect(200);

    expect(res.body).toMatchObject({ merged: true, finalName: "Bench Press" });
    const userId = (await findUserByEmail(alice.email))!.id;
    expect((await listExercises(userId, 1))[0]!.exercise_name).toBe("Bench Press");
  });
});
