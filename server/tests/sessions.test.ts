import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "../src/app";
import { DEFAULT_SPLIT } from "@dashboard/shared";
import { pool } from "../src/db/pool";
import { T } from "../src/config";
import { getOrCreateSession, findSession, listSessions } from "../src/repositories/sessions";
import { createUserWithProfile, findUserByEmail } from "../src/repositories/users";

const app = createApp();
const alice = { email: "alice@example.com", password: "correct-horse-9" };
const bob = { email: "bob@example.com", password: "correct-horse-9" };

async function idFor(creds: typeof alice) {
  const agent = request.agent(app);
  await agent.post("/api/auth/register").send(creds);
  return { agent, id: (await findUserByEmail(creds.email))!.id };
}

describe("sessions", () => {
  it("snapshots day_name from the split at creation", async () => {
    const { id } = await idFor(alice);
    // DEFAULT_SPLIT: day_type 3 is Push.
    const s = await getOrCreateSession(id, "2026-08-16", 3, DEFAULT_SPLIT);
    expect(s.day_name).toBe("Push");
  });

  it("falls back to 'Workout' for a day_type the split does not define", async () => {
    const { id } = await idFor(alice);
    const s = await getOrCreateSession(id, "2026-08-16", 99, DEFAULT_SPLIT);
    expect(s.day_name).toBe("Workout");
  });

  it("does NOT recompute day_name on a later call", async () => {
    const { id } = await idFor(alice);
    await getOrCreateSession(id, "2026-08-16", 1, DEFAULT_SPLIT); // Legs

    const renamed = { ...DEFAULT_SPLIT, days: [{ day_type: 1, label: "Leg Day" }] };
    const again = await getOrCreateSession(id, "2026-08-16", 1, renamed as never);

    // The snapshot keeps history after a split rename: day_type is reused ('Upper A' and 'Legs' are both 1).
    expect(again.day_name).toBe("Legs");
  });

  it("is idempotent for the same date and day_type", async () => {
    const { id } = await idFor(alice);
    const a = await getOrCreateSession(id, "2026-08-16", 1, DEFAULT_SPLIT);
    const b = await getOrCreateSession(id, "2026-08-16", 1, DEFAULT_SPLIT);
    expect(b.id).toBe(a.id);
  });

  it("returns the date as a string, unshifted", async () => {
    const { id } = await idFor(alice);
    // June is BST; a Date round trip would render this as the 25th.
    const s = await getOrCreateSession(id, "2026-06-26", 1, DEFAULT_SPLIT);
    expect(s.date).toBe("2026-06-26");
    expect(typeof s.date).toBe("string");
  });

  it("GET /session does not create one", async () => {
    const { agent, id } = await idFor(alice);
    const res = await agent.get("/api/workouts/session?date=2026-08-16&day_type=1").expect(200);
    expect(res.body).toBeNull();
    expect(await findSession(id, "2026-08-16", 1)).toBeNull();
  });

  it("GET /session holds the day's sets and cardio, and nobody else's", async () => {
    const { agent } = await idFor(alice);
    const other = (await idFor(bob)).agent;
    const day = { date: "2026-08-16", day_type: 1 };
    for (const [who, kg] of [[agent, 100], [other, 60]] as const) {
      await who.post("/api/workouts/sets").send({ ...day, exercise_name: "Squat", set_number: 2, weight_kg: kg, reps: 5 }).expect(201);
      await who.post("/api/workouts/sets").send({ ...day, exercise_name: "Squat", set_number: 1, weight_kg: kg, reps: 8 }).expect(201);
      await who.post("/api/cardio").send({ ...day, exercise: `Bike ${kg}`, duration_minutes: 20 }).expect(201);
    }
    const { body } = await agent.get("/api/workouts/session?date=2026-08-16&day_type=1").expect(200);
    expect(body).toMatchObject({ date: "2026-08-16", day_name: "Legs" });
    expect(body.sets.map((s: { set_number: number; weight_kg: number }) => [s.set_number, s.weight_kg])).toEqual([[1, 100], [2, 100]]);
    expect(body.cardio.map((c: { exercise: string }) => c.exercise)).toEqual(["Bike 100"]);
  });

  it("lists newest first and filters by the snapshotted day_name", async () => {
    const { agent, id } = await idFor(alice);
    await getOrCreateSession(id, "2026-08-10", 1, DEFAULT_SPLIT); // Legs
    await getOrCreateSession(id, "2026-08-14", 3, DEFAULT_SPLIT); // Push

    const all = await agent.get("/api/workouts/sessions").expect(200);
    expect(all.body.map((s: { date: string }) => s.date)).toEqual(["2026-08-14", "2026-08-10"]);

    const legs = await agent.get("/api/workouts/sessions?day_name=Legs").expect(200);
    expect(legs.body).toHaveLength(1);
  });

  it("paginates", async () => {
    const { agent, id } = await idFor(alice);
    for (const d of ["2026-08-10", "2026-08-11", "2026-08-12"]) {
      await getOrCreateSession(id, d, 1, DEFAULT_SPLIT);
    }
    const page = await agent.get("/api/workouts/sessions?limit=2&offset=1").expect(200);
    expect(page.body.map((s: { date: string }) => s.date)).toEqual(["2026-08-11", "2026-08-10"]);
  });

  it("day-names lists the distinct snapshots", async () => {
    const { agent, id } = await idFor(alice);
    await getOrCreateSession(id, "2026-08-10", 1, DEFAULT_SPLIT); // Legs
    await getOrCreateSession(id, "2026-08-14", 3, DEFAULT_SPLIT); // Push
    await getOrCreateSession(id, "2026-08-17", 3, DEFAULT_SPLIT); // Push again

    const other = await idFor(bob);
    await getOrCreateSession(other.id, "2026-08-14", 2, DEFAULT_SPLIT); // Pull

    const res = await agent.get("/api/workouts/day-names").expect(200);
    expect(res.body).toEqual(["Legs", "Push"]);
    expect((await other.agent.get("/api/workouts/day-names").expect(200)).body).toEqual(["Pull"]);
  });

  it("lists each session's lifts and sets, and 0 for a session without sets", async () => {
    const { agent, id } = await idFor(alice);
    const log = (exercise_name: string, set_number: number) =>
      agent.post("/api/workouts/sets").send({
        date: "2026-08-10", day_type: 1, exercise_name, set_number, weight_kg: 100, reps: 5, is_bodyweight: false,
      }).expect(201);
    await log("Squat", 1);
    await log("Squat", 2);
    await log("Lunge", 1);
    await getOrCreateSession(id, "2026-08-11", 3, DEFAULT_SPLIT); // a cardio-only shape: no sets

    const res = await agent.get("/api/workouts/sessions").expect(200);
    expect(res.body.map((s: { date: string; lifts: number; sets: number }) => [s.date, s.lifts, s.sets])).toEqual([
      ["2026-08-11", 0, 0],
      ["2026-08-10", 2, 3],
    ]);
  });

  it("totals each session's weight, leaving bodyweight sets out, added weight included", async () => {
    const { agent, id } = await idFor(alice);
    const log = (exercise_name: string, over: object) =>
      agent.post("/api/workouts/sets").send({
        date: "2026-08-10", day_type: 1, exercise_name, set_number: 1, weight_kg: 62.5, reps: 5, is_bodyweight: false, ...over,
      }).expect(201);
    await log("Squat", {});
    // A single-sided set counts its weaker side, as the review does.
    await log("Curl", { weight_kg: 10, reps: undefined, reps_left: 6, reps_right: 8 });
    await log("Pull Up", { weight_kg: 10, is_bodyweight: true });
    await log("Pull Up", { date: "2026-08-09", weight_kg: 10, is_bodyweight: true });
    await getOrCreateSession(id, "2026-08-08", 3, DEFAULT_SPLIT);
    const res = await agent.get("/api/workouts/sessions").expect(200);
    expect(res.body.map((s: { volume_kg: number }) => s.volume_kg)).toEqual([372.5, 0, 0]);
  });

  it("lists at once for an account the database hasn't counted yet, as after a restore", async () => {
    const withYears = async (email: string) => {
      const { id } = await createUserWithProfile(email, "x");
      await pool.query(
        `WITH days AS (
           INSERT INTO ${T.workoutSessions} (user_id, date, day_type, day_name)
           SELECT $1::uuid, DATE '2023-01-01' + d, 1, 'Legs' FROM generate_series(0, 1199) d RETURNING id
         )
         INSERT INTO ${T.workoutSets} (user_id, session_id, exercise_name, set_number, weight_kg, reps)
         SELECT $1::uuid, days.id, 'Lift ' || lift, n, 50, 8
           FROM days, generate_series(1, 5) lift, generate_series(1, 3) n`,
        [id],
      );
      return id;
    };
    // Counted while it held only the first account, so Postgres expects one row for the second.
    await withYears(alice.email);
    await pool.query(`ANALYZE ${T.workoutSets}`);
    await pool.query(`ANALYZE ${T.workoutSessions}`);
    const id = await withYears(bob.email);

    const started = performance.now();
    // As many as the year asks for: with a page's 100, far fewer lookups run.
    const sessions = await listSessions(id, { limit: 1478, offset: 0 });
    expect(performance.now() - started).toBeLessThan(1_000);
    expect(sessions).toHaveLength(1200);
    expect(sessions[0]).toMatchObject({ date: "2026-04-14", lifts: 5, sets: 15, volume_kg: 6000 });
  }, 60_000);

  it("keeps sessions on or after since", async () => {
    const { agent, id } = await idFor(alice);
    for (const d of ["2026-08-09", "2026-08-10", "2026-08-11"]) await getOrCreateSession(id, d, 1, DEFAULT_SPLIT);
    const res = await agent.get("/api/workouts/sessions?since=2026-08-10").expect(200);
    expect(res.body.map((s: { date: string }) => s.date)).toEqual(["2026-08-11", "2026-08-10"]);
    await agent.get("/api/workouts/sessions?since=10-08-2026").expect(400);
  });
});

describe("session ownership scoping", () => {
  it("never returns another user's sessions", async () => {
    const { id: aliceId } = await idFor(alice);
    const { agent: bobAgent, id: bobId } = await idFor(bob);

    await getOrCreateSession(aliceId, "2026-08-16", 1, DEFAULT_SPLIT);
    await getOrCreateSession(bobId, "2026-08-15", 1, DEFAULT_SPLIT);

    const seen = await bobAgent.get("/api/workouts/sessions").expect(200);
    expect(seen.body).toHaveLength(1);
    expect(seen.body[0].date).toBe("2026-08-15");

    expect(await listSessions(aliceId, { limit: 50, offset: 0 })).toHaveLength(1);
  });

  it("the same date and day_type for two users does not collide", async () => {
    const { id: aliceId } = await idFor(alice);
    const { id: bobId } = await idFor(bob);
    // UNIQUE is (user_id, date, day_type), not (date, day_type).
    const a = await getOrCreateSession(aliceId, "2026-08-16", 1, DEFAULT_SPLIT);
    const b = await getOrCreateSession(bobId, "2026-08-16", 1, DEFAULT_SPLIT);
    expect(a.id).not.toBe(b.id);
  });
});
