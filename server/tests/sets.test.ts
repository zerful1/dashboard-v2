import { describe, it, expect } from "vitest";
import request from "supertest";
import { MAX_DAY_EXERCISES } from "@dashboard/shared";
import { createApp } from "../src/app";
import { pool } from "../src/db/pool";
import { T } from "../src/config";
import { lastTimes as lastTimesOf } from "../src/repositories/sets";
import { createUserWithProfile, findUserByEmail } from "../src/repositories/users";

const app = createApp();
const alice = { email: "alice@example.com", password: "correct-horse-9" };
const bob = { email: "bob@example.com", password: "correct-horse-9" };

async function signedIn(creds: typeof alice) {
  const agent = request.agent(app);
  await agent.post("/api/auth/register").send(creds);
  return agent;
}

const set = (over: Record<string, unknown> = {}) => ({
  date: "2026-08-16",
  day_type: 1,
  exercise_name: "Squat",
  set_number: 1,
  weight_kg: 100,
  reps: 5,
  is_bodyweight: false,
  ...over,
});

describe("sets", () => {
  it("creates the session implicitly on first log", async () => {
    const agent = await signedIn(alice);
    await agent.post("/api/workouts/sets").send(set()).expect(201);

    const s = await agent.get("/api/workouts/session?date=2026-08-16&day_type=1").expect(200);
    expect(s.body).not.toBeNull();
    expect(s.body.day_name).toBe("Legs"); // DEFAULT_SPLIT day_type 1
  });

  it("upserts the same set_number rather than duplicating", async () => {
    const agent = await signedIn(alice);
    await agent.post("/api/workouts/sets").send(set({ reps: 5 })).expect(201);
    await agent.post("/api/workouts/sets").send(set({ reps: 8 })).expect(201);

    const userId = (await findUserByEmail(alice.email))!.id;
    const { rows } = await pool.query(`SELECT reps FROM ${T.workoutSets} WHERE user_id = $1`, [
      userId,
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0].reps).toBe(8);
  });

  // Two screens open on one lift both offer set 1, and the second used to take the first one's place.
  it("refuses a new set whose number is taken, but not the same one sent again", async () => {
    const agent = await signedIn(alice);
    const first = await agent.post("/api/workouts/sets").send(set({ is_new: true })).expect(201);
    const again = await agent.post("/api/workouts/sets").send(set({ is_new: true })).expect(201);
    expect(again.body.id).toBe(first.body.id);

    const other = await agent.post("/api/workouts/sets").send(set({ is_new: true, weight_kg: 60 })).expect(409);
    expect(other.body.message).toBe("Set 1 was already logged. This one isn't saved.");
    const kept = await agent.get("/api/workouts/session?date=2026-08-16&day_type=1").expect(200);
    expect(kept.body.sets).toMatchObject([{ weight_kg: 100, reps: 5 }]);
  });

  it("tells one side from another in a new set sent twice", async () => {
    const agent = await signedIn(alice);
    const sided = (left: number, right: number) => set({ is_new: true, reps: undefined, reps_left: left, reps_right: right });
    await agent.post("/api/workouts/sets").send(sided(8, 10)).expect(201);
    await agent.post("/api/workouts/sets").send(sided(8, 10)).expect(201);
    await agent.post("/api/workouts/sets").send(sided(8, 9)).expect(409);
  });

  it("keeps the weight added to a bodyweight set, and 0 for a plain one", async () => {
    const agent = await signedIn(alice);
    const res = await agent
      .post("/api/workouts/sets")
      .send(set({ exercise_name: "Pull Up", is_bodyweight: true, weight_kg: 10 }))
      .expect(201);
    expect(res.body).toMatchObject({ weight_kg: 10, is_bodyweight: true });
    // Logged again without it, the added weight goes.
    const plain = await agent
      .post("/api/workouts/sets")
      .send(set({ exercise_name: "Pull Up", is_bodyweight: true, weight_kg: 0 }))
      .expect(201);
    expect(plain.body).toMatchObject({ id: res.body.id, weight_kg: 0 });
  });

  it("returns weight as a number, not a numeric string", async () => {
    const agent = await signedIn(alice);
    const res = await agent.post("/api/workouts/sets").send(set({ weight_kg: 82.5 })).expect(201);
    expect(res.body.weight_kg).toBe(82.5);
    expect(typeof res.body.weight_kg).toBe("number");
  });

  it("rejects zero reps and a negative weight", async () => {
    const agent = await signedIn(alice);
    await agent.post("/api/workouts/sets").send(set({ reps: 0 })).expect(400);
    await agent.post("/api/workouts/sets").send(set({ weight_kg: -5 })).expect(400);
  });

  it("deletes a set and 404s the second time", async () => {
    const agent = await signedIn(alice);
    const created = await agent.post("/api/workouts/sets").send(set()).expect(201);
    await agent.delete(`/api/workouts/sets/${created.body.id}`).expect(204);
    await agent.delete(`/api/workouts/sets/${created.body.id}`).expect(404);
  });

  /** `?before=…&name=A&name=B`, each name encoded. */
  const lastTimes = (agent: ReturnType<typeof request.agent>, before: string, ...names: string[]) =>
    agent.get(`/api/workouts/last-times?before=${before}&${names.map((n) => `name=${encodeURIComponent(n)}`).join("&")}`);

  it("last-times returns the newest earlier session holding each exercise, with its date", async () => {
    const agent = await signedIn(alice);
    await agent.post("/api/workouts/sets").send(set({ date: "2026-08-09", weight_kg: 95 })).expect(201);
    await agent.post("/api/workouts/sets").send(set({ date: "2026-08-16", weight_kg: 100 })).expect(201);

    // Before is exclusive, so today's 100 kg is never "last time".
    const res = await lastTimes(agent, "2026-08-16", "Squat").expect(200);
    expect(res.body.Squat.date).toBe("2026-08-09");
    expect(res.body.Squat.sets.map((s: { weight_kg: number }) => s.weight_kg)).toEqual([95]);
  });

  it("last-times looks across day types", async () => {
    const agent = await signedIn(alice);
    await agent.post("/api/workouts/sets").send(set({ date: "2026-08-09", day_type: 1, weight_kg: 95 })).expect(201);
    await agent.post("/api/workouts/sets").send(set({ date: "2026-08-12", day_type: 2, weight_kg: 97.5 })).expect(201);

    const res = await lastTimes(agent, "2026-08-16", "Squat").expect(200);
    expect(res.body.Squat.date).toBe("2026-08-12");
    expect(res.body.Squat.sets[0].weight_kg).toBe(97.5);
  });

  it("last-times breaks a same-day tie by the later session", async () => {
    const agent = await signedIn(alice);
    await agent.post("/api/workouts/sets").send(set({ date: "2026-08-12", day_type: 1, weight_kg: 90 })).expect(201);
    await agent.post("/api/workouts/sets").send(set({ date: "2026-08-12", day_type: 2, weight_kg: 92 })).expect(201);

    const res = await lastTimes(agent, "2026-08-16", "Squat").expect(200);
    expect(res.body.Squat.sets[0].weight_kg).toBe(92);
  });

  it("last-times returns all of that session's sets of the exercise, in order, and only them", async () => {
    const agent = await signedIn(alice);
    await agent.post("/api/workouts/sets").send(set({ date: "2026-08-09", set_number: 2, reps: 6 })).expect(201);
    await agent.post("/api/workouts/sets").send(set({ date: "2026-08-09", set_number: 1, reps: 8 })).expect(201);
    await agent.post("/api/workouts/sets").send(set({ date: "2026-08-09", exercise_name: "Lunge" })).expect(201);

    const res = await lastTimes(agent, "2026-08-16", "Squat").expect(200);
    expect(Object.keys(res.body)).toEqual(["Squat"]);
    expect(res.body.Squat.sets.map((s: { set_number: number; reps: number }) => [s.set_number, s.reps])).toEqual([
      [1, 8],
      [2, 6],
    ]);
  });

  it("last-times leaves out a name with nothing before the date", async () => {
    const agent = await signedIn(alice);
    await agent.post("/api/workouts/sets").send(set({ date: "2026-08-16" })).expect(201);
    const res = await lastTimes(agent, "2026-08-16", "Squat", "Bench Press").expect(200);
    expect(res.body).toEqual({});
  });

  it("last-times round-trips a name with & + and , in it", async () => {
    const agent = await signedIn(alice);
    const name = "Row & Press, wide+";
    await agent.post("/api/workouts/sets").send(set({ date: "2026-08-09", exercise_name: name })).expect(201);
    const res = await lastTimes(agent, "2026-08-16", name, "Squat").expect(200);
    expect(Object.keys(res.body)).toEqual([name]);
  });

  // In a plain object these are there already, so the whole day lost its last times.
  it("last-times takes any name", async () => {
    const agent = await signedIn(alice);
    for (const name of ["constructor", "__proto__"]) {
      await agent.post("/api/workouts/sets").send(set({ date: "2026-08-09", exercise_name: name })).expect(201);
    }
    const res = await lastTimes(agent, "2026-08-16", "constructor", "__proto__", "toString").expect(200);
    const found = Object.entries(JSON.parse(res.text) as Record<string, { date: string; sets: unknown[] }>);
    expect(found.map(([name, t]) => [name, t.date, t.sets.length]).sort()).toEqual([["__proto__", "2026-08-09", 1], ["constructor", "2026-08-09", 1]]);
  });

  it("last-times validates its query", async () => {
    const agent = await signedIn(alice);
    await agent.get("/api/workouts/last-times?before=2026-08-16").expect(400);
    await lastTimes(agent, "16-08-2026", "Squat").expect(400);
    await lastTimes(agent, "2026-08-16", "x".repeat(81)).expect(400);
    // As many as a day can hold, or Gym's last times would fail on a full day.
    const names = Array.from({ length: MAX_DAY_EXERCISES + 1 }, (_, i) => `Lift ${i}`);
    await lastTimes(agent, "2026-08-16", ...names).expect(400);
    await lastTimes(agent, "2026-08-16", ...names.slice(1)).expect(200);
  });

  it("last-times answers at once for an account the database hasn't counted yet, as after a restore", async () => {
    const lifts = ["Lift 1", "Lift 2", "Lift 3", "Lift 4", "Lift 5"];
    const withAYear = async (email: string) => {
      const { id } = await createUserWithProfile(email, "x");
      await pool.query(
        `WITH days AS (
           INSERT INTO ${T.workoutSessions} (user_id, date, day_type, day_name)
           SELECT $1::uuid, DATE '2025-08-01' + d, 1, 'Legs' FROM generate_series(0, 199) d RETURNING id
         )
         INSERT INTO ${T.workoutSets} (user_id, session_id, exercise_name, set_number, weight_kg, reps)
         SELECT $1::uuid, days.id, 'Lift ' || lift, n, 50, 8
           FROM days, generate_series(1, 5) lift, generate_series(1, 3) n`,
        [id],
      );
      return id;
    };
    // Counted while it held only the first account, so Postgres expects one row for the second.
    await withAYear(alice.email);
    await pool.query(`ANALYZE ${T.workoutSets}`);
    await pool.query(`ANALYZE ${T.workoutSessions}`);
    const id = await withAYear(bob.email);

    const started = performance.now();
    const times = await lastTimesOf(id, lifts, "2026-08-16");
    expect(performance.now() - started).toBeLessThan(2_000);
    expect(Object.keys(times)).toEqual(lifts);
    expect(times["Lift 1"]).toMatchObject({ date: "2026-02-16", sets: [{ set_number: 1 }, { set_number: 2 }, { set_number: 3 }] });
  });

  it("last-times needs a session", async () => {
    await request(app).get("/api/workouts/last-times?before=2026-08-16&name=Squat").expect(401);
  });
});

/** Both sides and no `reps`: the counted number is the server's to derive. */
const sided = (left: number, right: number, over: Record<string, unknown> = {}) => {
  const { reps: _counted, ...rest } = set(over);
  return { ...rest, reps_left: left, reps_right: right };
};

describe("single-sided sets", () => {
  it("stores both sides and counts the weaker one", async () => {
    const agent = await signedIn(alice);
    const res = await agent.post("/api/workouts/sets").send(sided(7, 8)).expect(201);
    expect(res.body).toMatchObject({ reps: 7, reps_left: 7, reps_right: 8 });

    const s = (await agent.get("/api/workouts/session?date=2026-08-16&day_type=1")).body;
    const list = await agent.get(`/api/workouts/sets?session_id=${s.id}`).expect(200);
    expect(list.body[0]).toMatchObject({ reps: 7, reps_left: 7, reps_right: 8 });
  });

  it("counts equal sides as that number", async () => {
    const agent = await signedIn(alice);
    const res = await agent.post("/api/workouts/sets").send(sided(8, 8)).expect(201);
    expect(res.body).toMatchObject({ reps: 8, reps_left: 8, reps_right: 8 });
  });

  it("refuses one side alone, both sides with reps, and no reps at all", async () => {
    const agent = await signedIn(alice);
    const { reps: _r, ...noReps } = set();
    await agent.post("/api/workouts/sets").send({ ...noReps, reps_left: 7 }).expect(400);
    await agent.post("/api/workouts/sets").send({ ...set(), reps_left: 7, reps_right: 8 }).expect(400);
    await agent.post("/api/workouts/sets").send(noReps).expect(400);
    // Positive complement: a plain set still goes in.
    await agent.post("/api/workouts/sets").send(set()).expect(201);
  });

  it("clears the sides when a set number is logged again as a plain set", async () => {
    const agent = await signedIn(alice);
    await agent.post("/api/workouts/sets").send(sided(7, 8)).expect(201);
    const res = await agent.post("/api/workouts/sets").send(set({ reps: 6 })).expect(201);
    expect(res.body).toMatchObject({ reps: 6, reps_left: null, reps_right: null });
  });

  it("returns the sides from last time", async () => {
    const agent = await signedIn(alice);
    await agent.post("/api/workouts/sets").send(sided(7, 8, { date: "2026-08-09" })).expect(201);
    const res = await agent.get("/api/workouts/last-times?before=2026-08-16&name=Squat").expect(200);
    expect(res.body.Squat.sets[0]).toMatchObject({ reps: 7, reps_left: 7, reps_right: 8 });
  });
});

describe("set ownership scoping", () => {
  it("never reads or deletes another user's sets", async () => {
    const aliceAgent = await signedIn(alice);
    const bobAgent = await signedIn(bob);

    const aliceSet = (await aliceAgent.post("/api/workouts/sets").send(set())).body;
    await bobAgent.post("/api/workouts/sets").send(set({ weight_kg: 60 })).expect(201);

    await bobAgent.delete(`/api/workouts/sets/${aliceSet.id}`).expect(404);

    // Bob asking for Alice's session id must return nothing, not her sets: the read is scoped by user_id.
    const aliceSession = (
      await aliceAgent.get("/api/workouts/session?date=2026-08-16&day_type=1")
    ).body;
    const seen = await bobAgent
      .get(`/api/workouts/sets?session_id=${aliceSession.id}`)
      .expect(200);
    expect(seen.body).toEqual([]);

    const userId = (await findUserByEmail(alice.email))!.id;
    const { rows } = await pool.query(`SELECT id FROM ${T.workoutSets} WHERE user_id = $1`, [
      userId,
    ]);
    expect(rows).toHaveLength(1);
  });

  it("never shows another user's sets as last time", async () => {
    const aliceAgent = await signedIn(alice);
    const bobAgent = await signedIn(bob);
    await bobAgent.post("/api/workouts/sets").send(set({ date: "2026-08-12", weight_kg: 60 })).expect(201);

    const none = await aliceAgent.get("/api/workouts/last-times?before=2026-08-16&name=Squat").expect(200);
    expect(none.body).toEqual({});

    // Bob's newer session must not outrank Alice's own older one either.
    await aliceAgent.post("/api/workouts/sets").send(set({ date: "2026-08-09", weight_kg: 95 })).expect(201);
    const own = await aliceAgent.get("/api/workouts/last-times?before=2026-08-16&name=Squat").expect(200);
    expect(own.body.Squat).toMatchObject({ date: "2026-08-09", sets: [{ weight_kg: 95 }] });
  });
});
