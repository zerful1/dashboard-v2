import { randomUUID } from "node:crypto";
import { describe, it, expect } from "vitest";
import request from "supertest";
import type { Goal } from "@dashboard/shared";
import { createApp } from "../src/app";
import { pool } from "../src/db/pool";
import { T } from "../src/config";
import { findUserByEmail } from "../src/repositories/users";
import { putBackSet, listSets } from "../src/repositories/sets";
import { listCardio, putBackCardio } from "../src/repositories/cardio";
import { listExercises, putBackExercise } from "../src/repositories/exercises";
import { listWeights, putBackWeight } from "../src/repositories/bodyWeight";
import { findSession } from "../src/repositories/sessions";
import { exportUserData } from "../src/repositories/export";
import { restoreUserData } from "../src/repositories/restore";

/** Undo writes a deleted row back exactly, and never over something logged in its place since. */

const app = createApp();
const alice = { email: "alice@example.com", password: "correct-horse-9" };
const bob = { email: "bob@example.com", password: "correct-horse-9" };

async function signedIn(creds: typeof alice) {
  const agent = request.agent(app);
  await agent.post("/api/auth/register").send(creds);
  return { agent, id: (await findUserByEmail(creds.email))!.id };
}
type Agent = Awaited<ReturnType<typeof signedIn>>["agent"];

const DAY = { date: "2026-03-16", day_type: 1 };
/** A day from an older split: today's calls day_type 1 something else. */
const SESSION = { ...DAY, day_name: "Upper A", created_at: "2026-03-16T18:30:00.000Z" };
const SET = {
  exercise_name: "Bench Press", set_number: 2, weight_kg: 62.5, reps: 7, reps_left: null, reps_right: null, is_bodyweight: false,
};
const CARDIO = {
  id: "7d0f3a52-4b1c-4f7e-9a63-0c5e8d2b1f40",
  exercise: "Treadmill", distance_miles: 3.1, duration_minutes: 28, speed: 6.5, incline: 1.5, calories_burned: 310,
  created_at: "2026-03-16T19:00:00.000Z",
};

const sessionOf = async (agent: Agent) =>
  (await agent.get(`/api/workouts/session?date=${DAY.date}&day_type=1`).expect(200)).body;

describe("undoing a deleted set", () => {
  it("brings the session back under its old name and time, not today's split's", async () => {
    const { agent, id } = await signedIn(alice);
    await pool.query(`INSERT INTO ${T.workoutSessions} (user_id, date, day_type, day_name, created_at) VALUES ($1, $2, 1, $3, $4)`, [
      id, DAY.date, SESSION.day_name, SESSION.created_at,
    ]);
    const set = (await agent.post("/api/workouts/sets").send({ ...DAY, exercise_name: "Bench Press", set_number: 2, weight_kg: 62.5, reps: 7 }).expect(201)).body;
    const session = await sessionOf(agent);
    expect(session.day_name).toBe("Upper A");

    await agent.delete(`/api/workouts/sets/${set.id}`).expect(204);
    expect(await sessionOf(agent)).toBeNull();

    const { date, day_type, day_name, created_at } = session;
    await agent.post("/api/workouts/sets/undo-delete").send({ session: { date, day_type, day_name, created_at }, ...SET }).expect(201);

    const back = await sessionOf(agent);
    expect(back).toMatchObject(SESSION);
    const sets = (await agent.get(`/api/workouts/sets?session_id=${back.id}`).expect(200)).body;
    expect(sets).toHaveLength(1);
    expect(sets[0]).toMatchObject(SET);
  });

  it("joins the session still there, and leaves that one's name alone", async () => {
    const { agent } = await signedIn(alice);
    await agent.post("/api/workouts/sets").send({ ...DAY, exercise_name: "Bench Press", set_number: 1, weight_kg: 60, reps: 8 }).expect(201);
    const { sets: _one, ...before } = await sessionOf(agent);
    await agent.post("/api/workouts/sets/undo-delete").send({ session: SESSION, ...SET }).expect(201);
    const { sets, ...after } = await sessionOf(agent);
    expect(after).toEqual(before);
    expect(sets).toHaveLength(2);
  });

  it("refuses when the set number has been logged again, and changes nothing", async () => {
    const { agent } = await signedIn(alice);
    await agent.post("/api/workouts/sets").send({ ...DAY, exercise_name: "Bench Press", set_number: 2, weight_kg: 65, reps: 5 }).expect(201);
    const res = await agent.post("/api/workouts/sets/undo-delete").send({ session: SESSION, ...SET }).expect(409);
    expect(res.body.message).toBe("Set 2 has been logged again, so the old one stays deleted");
    const sets = (await agent.get(`/api/workouts/sets?session_id=${(await sessionOf(agent)).id}`)).body;
    expect(sets).toHaveLength(1);
    expect(sets[0].weight_kg).toBe(65);
  });

  it("keeps the added weight of a bodyweight set", async () => {
    const { agent } = await signedIn(alice);
    const pullUp = { ...SET, exercise_name: "Pull Ups", weight_kg: 10, reps: 8, is_bodyweight: true };
    const res = await agent.post("/api/workouts/sets/undo-delete").send({ session: SESSION, ...pullUp }).expect(201);
    expect(res.body).toMatchObject(pullUp);
  });

  it("keeps both sides of a single-sided set, and answers a wrong pair with 400", async () => {
    const { agent } = await signedIn(alice);
    const sided = { ...SET, reps: 7, reps_left: 7, reps_right: 9 };
    const res = await agent.post("/api/workouts/sets/undo-delete").send({ session: SESSION, ...sided }).expect(201);
    expect(res.body).toMatchObject(sided);
    await agent.post("/api/workouts/sets/undo-delete").send({ session: SESSION, ...sided, reps: 9, set_number: 3 }).expect(400);
    await agent.post("/api/workouts/sets/undo-delete").send({ session: SESSION, ...sided, reps_right: null, set_number: 3 }).expect(400);
  });
});

describe("undoing a deleted cardio entry", () => {
  it("brings it and its session back, in the order it was logged", async () => {
    const { agent, id } = await signedIn(alice);
    const first = (await agent.post("/api/cardio").send({ ...DAY, ...CARDIO }).expect(201)).body;
    await agent.post("/api/cardio").send({ ...DAY, exercise: "Bike" }).expect(201);
    // What the client sends back is what the list gave it.
    const { id: sessionId } = await sessionOf(agent);
    const listed = (await agent.get(`/api/cardio?session_id=${sessionId}`)).body[0];
    expect(listed.created_at).toEqual(expect.any(String));
    await agent.delete(`/api/cardio/${first.id}`).expect(204);
    await agent.post("/api/cardio/undo-delete").send({ session: SESSION, ...CARDIO, created_at: listed.created_at }).expect(201);
    expect((await listCardio(id, sessionId)).map((e) => e.exercise)).toEqual(["Treadmill", "Bike"]);
  });

  it("recreates a session that went with it under its old name", async () => {
    const { agent } = await signedIn(alice);
    const res = await agent.post("/api/cardio/undo-delete").send({ session: SESSION, ...CARDIO }).expect(201);
    expect(res.body).toMatchObject(CARDIO);
    expect(await sessionOf(agent)).toMatchObject(SESSION);
  });

  it("keeps an old entry's missing time missing", async () => {
    const { agent } = await signedIn(alice);
    const res = await agent.post("/api/cardio/undo-delete").send({ session: SESSION, ...CARDIO, created_at: null }).expect(201);
    expect(res.body.created_at).toBeNull();
  });
});

describe("undoing a deleted exercise", () => {
  const add = async (agent: Agent, exercise_name: string) =>
    (await agent.post("/api/exercises").send({ day_type: 1, exercise_name }).expect(201)).body as { id: string; sort_order: number };
  const names = async (agent: Agent) =>
    (await agent.get("/api/exercises?day_type=1")).body.map((e: { exercise_name: string }) => e.exercise_name);
  const undo = (agent: Agent, exercise_name: string, sort_order: number) =>
    agent.post("/api/exercises/undo-delete").send({ day_type: 1, exercise_name, sort_order });

  it("puts it back where it was, first, middle or last", async () => {
    const { agent } = await signedIn(alice);
    for (const n of ["A", "B", "C"]) await add(agent, n);
    for (const n of ["A", "B", "C"]) {
      const row = (await agent.get("/api/exercises?day_type=1")).body.find((e: { exercise_name: string }) => e.exercise_name === n);
      await agent.delete(`/api/exercises/${row.id}`).expect(204);
      await undo(agent, n, row.sort_order).expect(201);
      expect(await names(agent), n).toEqual(["A", "B", "C"]);
    }
  });

  it("moves the later ones down when its place has been taken", async () => {
    const { agent } = await signedIn(alice);
    await add(agent, "A");
    const b = await add(agent, "B");
    const c = await add(agent, "C");
    await agent.delete(`/api/exercises/${b.id}`).expect(204);
    const a = (await agent.get("/api/exercises?day_type=1")).body[0];
    // A reorder numbers the day again from 1, so C now holds B's old place.
    await agent.post("/api/exercises/reorder").send({ day_type: 1, ordered_ids: [a.id, c.id] }).expect(200);
    await undo(agent, "B", b.sort_order).expect(201);
    expect(await names(agent)).toEqual(["A", "B", "C"]);
    expect((await agent.get("/api/exercises?day_type=1")).body.map((e: { sort_order: number }) => e.sort_order)).toEqual([1, 2, 3]);
  });

  it("refuses when the day has that exercise again", async () => {
    const { agent } = await signedIn(alice);
    await add(agent, "squat");
    await undo(agent, "Squat", 1).expect(409);
    expect(await names(agent)).toEqual(["squat"]);
  });
});

describe("undoing a removed goal", () => {
  const goals = async (agent: Agent) => (await agent.get("/api/goals").expect(200)).body as Goal[];
  const undo = (agent: Agent, { kind, exercise_name, target_kg, start_kg, created_at }: Goal) =>
    agent.post("/api/goals/undo-delete").send({ kind, exercise_name, target_kg, start_kg, created_at });

  it("brings it back with the start it had, in its old place", async () => {
    const { agent } = await signedIn(alice);
    await agent.post("/api/workouts/sets").send({ date: "2026-03-01", day_type: 1, exercise_name: "Row", set_number: 1, weight_kg: 60, reps: 8, is_bodyweight: false }).expect(201);
    for (const exercise_name of ["Row", "Squat"]) await agent.post("/api/goals/lifts").send({ exercise_name, target_kg: 80 }).expect(201);
    const [row] = await goals(agent);
    await agent.delete(`/api/goals/${row!.id}`).expect(204);
    // Heavier since: set again it would start from here, as if the way so far had not been come.
    await agent.post("/api/workouts/sets").send({ date: "2026-03-08", day_type: 1, exercise_name: "Row", set_number: 1, weight_kg: 70, reps: 8, is_bodyweight: false }).expect(201);
    await undo(agent, row!).expect(201);
    expect((await goals(agent)).map((g) => [g.exercise_name, g.start_kg])).toEqual([["Row", 60], ["Squat", null]]);
  });

  it("never replaces a goal set since, nor makes a sixth lift", async () => {
    const { agent } = await signedIn(alice);
    await agent.put("/api/goals/weight").send({ target_kg: 78 }).expect(200);
    const [old] = await goals(agent);
    await agent.delete(`/api/goals/${old!.id}`).expect(204);
    await agent.put("/api/goals/weight").send({ target_kg: 80 }).expect(200);
    const res = await undo(agent, old!).expect(409);
    expect(res.body.message).toMatch(/newer goal/);
    expect((await goals(agent)).map((g) => g.target_kg)).toEqual([80]);
    for (const exercise_name of ["A", "B", "C", "D", "E"]) await agent.post("/api/goals/lifts").send({ exercise_name, target_kg: 80 }).expect(201);
    await undo(agent, { ...old!, kind: "lift", exercise_name: "F" }).expect(409);
    expect(await goals(agent)).toHaveLength(6);
  });

  it("refuses a weight goal that names a lift, and a lift goal that doesn't", async () => {
    const { agent } = await signedIn(alice);
    const g = { target_kg: 80, start_kg: null, created_at: "2026-03-16T07:10:00.000Z" } as Goal;
    await undo(agent, { ...g, kind: "weight", exercise_name: "Row" }).expect(400);
    await undo(agent, { ...g, kind: "lift", exercise_name: null }).expect(400);
  });
});

describe("undoing a deleted weigh-in", () => {
  const OLD = { date: "2026-03-16", weight_kg: 80.4, notes: "after a run", created_at: "2026-03-16T07:10:00.000Z" };

  it("brings it back with its note and time", async () => {
    const { agent } = await signedIn(alice);
    await agent.post("/api/weight/undo-delete").send(OLD).expect(201);
    expect((await agent.get("/api/weight")).body[0]).toMatchObject(OLD);
  });

  it("refuses when the day has a new weigh-in, and keeps that one", async () => {
    const { agent } = await signedIn(alice);
    await agent.post("/api/weight").send({ date: OLD.date, weight_kg: 79.9 }).expect(201);
    const res = await agent.post("/api/weight/undo-delete").send(OLD).expect(409);
    expect(res.body.message).toBe("That day has a new weigh-in, so the old one stays deleted");
    const { body } = await agent.get("/api/weight");
    expect(body).toHaveLength(1);
    expect(body[0]).toMatchObject({ weight_kg: 79.9, notes: null });
  });
});

describe("undoing a deleted food entry", () => {
  const ENTRY = {
    date: "2026-03-16", name: "Oats", quantity: 80, unit: "g", calories: 304.4, protein_g: 10.4, fat_g: 5.6, carbs_g: 52,
    fibre_g: 7.2, sugar_g: null, sat_fat_g: 0.96, salt_g: 0.016,
  };

  it("goes back at the time it was eaten, with the nutrients it had", async () => {
    const { agent } = await signedIn(alice);
    const logged_at = "2026-03-16T07:45:00.000Z";
    await agent.post("/api/nutrition/diary").send({ ...ENTRY, name: "Banana" }).expect(201);
    await agent.post("/api/nutrition/diary").send({ ...ENTRY, logged_at }).expect(201);
    const { body } = await agent.get("/api/nutrition/diary?date=2026-03-16").expect(200);
    expect(body.map((e: { name: string }) => e.name)).toEqual(["Oats", "Banana"]);
    expect(body[0]).toMatchObject({ ...ENTRY, logged_at });
    // Without one the server still says now.
    expect(Date.now() - Date.parse(body[1].logged_at)).toBeLessThan(5 * 60_000);
  });

  it("answers a time that isn't one with 400", async () => {
    const { agent } = await signedIn(alice);
    await agent.post("/api/nutrition/diary").send({ ...ENTRY, logged_at: "breakfast" }).expect(400);
  });
});

// Food and cardio have no slot of their own: a restore knows them by id alone.
describe("restoring a download made before a delete and its Undo", () => {
  it("adds neither the food nor the cardio a second time", async () => {
    const { agent, id } = await signedIn(alice);
    const food = { date: DAY.date, name: "Oats", quantity: 80, unit: "g", calories: 304.4, protein_g: 10.4, fat_g: 5.6, carbs_g: 52 };
    await agent.post("/api/nutrition/diary").send(food).expect(201);
    await agent.post("/api/cardio").send({ ...DAY, exercise: "Treadmill" }).expect(201);
    const session = await sessionOf(agent);
    const file = await exportUserData(id);

    const eaten = (await agent.get(`/api/nutrition/diary?date=${DAY.date}`)).body[0];
    await agent.delete(`/api/nutrition/diary/${eaten.id}`).expect(204);
    const { user_id: _u, food_item_id: _f, ...entry } = eaten;
    await agent.post("/api/nutrition/diary").send(entry).expect(201);

    const ran = (await agent.get(`/api/cardio?session_id=${session.id}`)).body[0];
    await agent.delete(`/api/cardio/${ran.id}`).expect(204);
    const { date, day_type, day_name, created_at } = session;
    await agent.post("/api/cardio/undo-delete").send({ ...ran, session: { date, day_type, day_name, created_at } }).expect(201);

    const { added } = await restoreUserData(id, file.tables, { dryRun: false });
    expect(added).toMatchObject({ food_log_entries: 0, cardio_entries: 0, workout_sessions: 0 });
    expect((await agent.get(`/api/nutrition/diary?date=${DAY.date}`)).body).toHaveLength(1);
    expect(await listCardio(id, (await sessionOf(agent)).id)).toHaveLength(1);
  });

  it("refuses an id already held, by anyone, and changes nothing", async () => {
    const { agent: a, id: aliceId } = await signedIn(alice);
    const { agent: b, id: bobId } = await signedIn(bob);
    const food = { id: randomUUID(), date: DAY.date, name: "Oats", quantity: 1, unit: "serving", calories: 300, protein_g: 10, fat_g: 5, carbs_g: 50 };
    await a.post("/api/nutrition/diary").send(food).expect(201);
    await a.post("/api/cardio/undo-delete").send({ session: SESSION, ...CARDIO }).expect(201);
    for (const agent of [a, b]) {
      await agent.post("/api/nutrition/diary").send({ ...food, name: "Taken" }).expect(409);
      await agent.post("/api/cardio/undo-delete").send({ session: SESSION, ...CARDIO, exercise: "Taken" }).expect(409);
    }
    expect((await a.get(`/api/nutrition/diary?date=${DAY.date}`)).body).toMatchObject([{ id: food.id, name: "Oats" }]);
    expect((await listCardio(aliceId, (await sessionOf(a)).id)).map((e) => e.exercise)).toEqual(["Treadmill"]);
    // Rolled back whole, so no empty session is left on bob's day.
    expect(await findSession(bobId, DAY.date, 1)).toBeNull();
  });
});

describe("undo ownership scoping", () => {
  it("needs a session", async () => {
    for (const path of ["workouts/sets", "cardio", "exercises", "weight"]) {
      await request(app).post(`/api/${path}/undo-delete`).send({}).expect(401);
    }
  });

  // The same day, slot and name exist on both accounts: bob's Undo must neither see nor move alice's.
  it("writes only into the caller's account, whatever another holds in that place", async () => {
    const { id: aliceId } = await signedIn(alice);
    const { id: bobId } = await signedIn(bob);
    const set = { exerciseName: "Bench Press", setNumber: 2, weightKg: 62.5, reps: 7, isBodyweight: false };
    const weight = { date: "2026-03-16", weight_kg: 80.4, created_at: SESSION.created_at };

    await putBackSet(aliceId, SESSION, set);
    await putBackCardio(aliceId, SESSION, CARDIO);
    await putBackExercise(aliceId, 1, "Squat", 1);
    await putBackWeight(aliceId, weight);
    const aliceSession = (await findSession(aliceId, DAY.date, 1))!;

    expect(await putBackSet(bobId, { ...SESSION, day_name: "Bob's" }, { ...set, weightKg: 40 })).not.toBeNull();
    await putBackCardio(bobId, SESSION, { ...CARDIO, id: randomUUID(), exercise: "Bike" });
    await putBackExercise(bobId, 1, "Squat", 1);
    // Into a taken place, so his later rows move down, and only his.
    await putBackExercise(bobId, 1, "Lunge", 1);
    expect(await putBackWeight(bobId, { ...weight, weight_kg: 95 })).not.toBeNull();

    const bobSession = (await findSession(bobId, DAY.date, 1))!;
    expect(bobSession.id).not.toBe(aliceSession.id);
    expect((await findSession(aliceId, DAY.date, 1))!.day_name).toBe("Upper A");
    expect((await listSets(aliceId, aliceSession.id)).map((s) => s.weight_kg)).toEqual([62.5]);
    expect((await listCardio(aliceId, aliceSession.id)).map((e) => e.exercise)).toEqual(["Treadmill"]);
    expect((await listExercises(aliceId, 1)).map((e) => e.sort_order)).toEqual([1]);
    expect((await listWeights(aliceId)).map((w) => w.weight_kg)).toEqual([80.4]);
    expect((await listWeights(bobId)).map((w) => w.weight_kg)).toEqual([95]);
  });
});
