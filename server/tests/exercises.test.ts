import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "../src/app";
import { listExercises, addExercise } from "../src/repositories/exercises";
import { findUserByEmail } from "../src/repositories/users";

const app = createApp();
const alice = { email: "alice@example.com", password: "correct-horse-9" };
const bob = { email: "bob@example.com", password: "correct-horse-9" };

async function signedIn(creds: typeof alice) {
  const agent = request.agent(app);
  await agent.post("/api/auth/register").send(creds);
  return agent;
}

describe("exercise template", () => {
  it("requires a session", async () => {
    await request(app).get("/api/exercises?day_type=1").expect(401);
  });

  it("adds in order and lists by sort_order", async () => {
    const agent = await signedIn(alice);
    await agent.post("/api/exercises").send({ day_type: 1, exercise_name: "Squat" }).expect(201);
    await agent
      .post("/api/exercises")
      .send({ day_type: 1, exercise_name: "Leg Press" })
      .expect(201);

    const res = await agent.get("/api/exercises?day_type=1").expect(200);
    expect(res.body.map((e: { exercise_name: string }) => e.exercise_name)).toEqual([
      "Squat",
      "Leg Press",
    ]);
    expect(res.body.map((e: { sort_order: number }) => e.sort_order)).toEqual([1, 2]);
  });

  it("keeps days separate", async () => {
    const agent = await signedIn(alice);
    await agent.post("/api/exercises").send({ day_type: 1, exercise_name: "Squat" }).expect(201);
    await agent.post("/api/exercises").send({ day_type: 2, exercise_name: "Row" }).expect(201);

    expect((await agent.get("/api/exercises?day_type=1")).body).toHaveLength(1);
    expect((await agent.get("/api/exercises?day_type=2")).body).toHaveLength(1);
  });

  it("blocks a same-day duplicate regardless of casing", async () => {
    const agent = await signedIn(alice);
    await agent.post("/api/exercises").send({ day_type: 1, exercise_name: "Squat" }).expect(201);
    await agent.post("/api/exercises").send({ day_type: 1, exercise_name: "squat" }).expect(409);
  });

  it("ALLOWS the same name on a different day", async () => {
    // Deliberate: the same name on two days is one exercise everywhere (stats merge by name, renames cascade).
    const agent = await signedIn(alice);
    await agent.post("/api/exercises").send({ day_type: 1, exercise_name: "Squat" }).expect(201);
    await agent.post("/api/exercises").send({ day_type: 2, exercise_name: "Squat" }).expect(201);
  });

  it("reorders from an explicit list", async () => {
    const agent = await signedIn(alice);
    const a = (await agent.post("/api/exercises").send({ day_type: 1, exercise_name: "A" })).body;
    const b = (await agent.post("/api/exercises").send({ day_type: 1, exercise_name: "B" })).body;
    const c = (await agent.post("/api/exercises").send({ day_type: 1, exercise_name: "C" })).body;

    const res = await agent
      .post("/api/exercises/reorder")
      .send({ day_type: 1, ordered_ids: [c.id, a.id, b.id] })
      .expect(200);

    expect(res.body.map((e: { exercise_name: string }) => e.exercise_name)).toEqual([
      "C",
      "A",
      "B",
    ]);
  });

  it("deletes a template row and 404s on an unknown id", async () => {
    const agent = await signedIn(alice);
    const a = (await agent.post("/api/exercises").send({ day_type: 1, exercise_name: "A" })).body;

    await agent.delete(`/api/exercises/${a.id}`).expect(204);
    expect((await agent.get("/api/exercises?day_type=1")).body).toHaveLength(0);
    await agent.delete(`/api/exercises/${a.id}`).expect(404);
  });
});

describe("exercise ownership scoping", () => {
  it("never lists, deletes or reorders another user's exercises", async () => {
    await signedIn(alice);
    const bobAgent = await signedIn(bob);
    const aliceId = (await findUserByEmail(alice.email))!.id;

    const aliceEx = await addExercise(aliceId, 1, "Alice Squat");
    await bobAgent
      .post("/api/exercises")
      .send({ day_type: 1, exercise_name: "Bob Squat" })
      .expect(201);

    const seen = await bobAgent.get("/api/exercises?day_type=1").expect(200);
    expect(seen.body).toHaveLength(1);
    expect(seen.body[0].exercise_name).toBe("Bob Squat");

    await bobAgent.delete(`/api/exercises/${aliceEx.id}`).expect(404);
    expect(await listExercises(aliceId, 1)).toHaveLength(1);

    // The UPDATE is scoped by user_id so it matches no row rather than erroring. Hers goes second: first is where she had it.
    await bobAgent
      .post("/api/exercises/reorder")
      .send({ day_type: 1, ordered_ids: [seen.body[0].id, aliceEx.id] })
      .expect(200);
    expect((await listExercises(aliceId, 1))[0]!.sort_order).toBe(1);
  });
});

describe("machine notes", () => {
  const notes = async (agent: Awaited<ReturnType<typeof signedIn>>) => (await agent.get("/api/exercises/notes")).body as unknown;
  const put = (agent: Awaited<ReturnType<typeof signedIn>>, exercise_name: string, note: string) => agent.put("/api/exercises/notes").send({ exercise_name, note });

  it("keeps one note an exercise, replaced by the next and removed by a blank", async () => {
    const agent = await signedIn(alice);
    expect((await put(agent, "Hack Squat", " Seat 4 ")).status).toBe(204);
    await put(agent, "Hack Squat", "Seat 5");
    expect(await notes(agent)).toEqual([{ exercise_name: "Hack Squat", note: "Seat 5" }]);
    await put(agent, "Hack Squat", "  ");
    expect(await notes(agent)).toEqual([]);
    expect((await put(agent, "Hack Squat", "x".repeat(121))).status).toBe(400);
  });

  it("never shows, changes or removes another user's", async () => {
    const one = await signedIn(alice);
    const two = await signedIn(bob);
    await put(one, "Hack Squat", "Seat 4");
    expect(await notes(two)).toEqual([]);
    await put(two, "Hack Squat", "Seat 9");
    await put(two, "Hack Squat", "");
    expect(await notes(one)).toEqual([{ exercise_name: "Hack Squat", note: "Seat 4" }]);
  });

  it("follows a rename, and a merge keeps the note of the name that stays", async () => {
    const agent = await signedIn(alice);
    for (const [day_type, exercise_name] of [[1, "Hack Squat"], [1, "Curl"], [2, "Cable Curl"]] as const) {
      await agent.post("/api/exercises").send({ day_type, exercise_name });
      await put(agent, exercise_name, `${exercise_name} note`);
    }
    await agent.post("/api/exercises/rename").send({ old_name: "Hack Squat", day_type: 1, new_name: "Machine Squat" });
    await agent.post("/api/exercises/rename").send({ old_name: "Curl", day_type: 1, new_name: "Cable Curl" });
    expect(await notes(agent)).toEqual([
      { exercise_name: "Cable Curl", note: "Cable Curl note" },
      { exercise_name: "Machine Squat", note: "Hack Squat note" },
    ]);
  });
});

describe("what an exercise works", () => {
  type Agent = Awaited<ReturnType<typeof signedIn>>;
  const list = async (agent: Agent) => (await agent.get("/api/exercises/muscles")).body as unknown;
  const put = (agent: Agent, exercise_name: string, works: { main: string[]; also: string[] } | null) =>
    agent.put("/api/exercises/muscles").send({ exercise_name, works });
  const chest = { main: ["chest"], also: ["triceps"] };
  const back = { main: ["lats"], also: [] };

  it("keeps one answer an exercise, replaced by the next and removed by null", async () => {
    const agent = await signedIn(alice);
    expect((await put(agent, "Press", chest)).status).toBe(204);
    await put(agent, "Dip", chest);
    await put(agent, "Press", back);
    expect(await list(agent)).toEqual([
      { exercise_name: "Dip", ...chest },
      { exercise_name: "Press", ...back },
    ]);
    expect((await put(agent, "Press", null)).status).toBe(204);
    expect(await list(agent)).toEqual([{ exercise_name: "Dip", ...chest }]);
  });

  it("keeps two empty lists, which hold the exercise off the map", async () => {
    const agent = await signedIn(alice);
    expect((await put(agent, "Neck Curl", { main: [], also: [] })).status).toBe(204);
    expect(await list(agent)).toEqual([{ exercise_name: "Neck Curl", main: [], also: [] }]);
  });

  it("refuses an unknown muscle, and one named twice", async () => {
    const agent = await signedIn(alice);
    expect((await put(agent, "Press", { main: ["elbow"], also: [] })).status).toBe(400);
    expect((await put(agent, "Press", { main: [], also: ["elbow"] })).status).toBe(400);
    expect((await put(agent, "Press", { main: ["chest"], also: ["chest"] })).status).toBe(400);
    expect((await put(agent, "Press", { main: ["chest", "chest"], also: [] })).status).toBe(400);
    expect((await put(agent, "Press", { main: [], also: ["abs", "abs"] })).status).toBe(400);
    expect(await list(agent)).toEqual([]);
  });

  it("never shows, changes or removes another user's", async () => {
    const one = await signedIn(alice);
    const two = await signedIn(bob);
    await put(one, "Press", chest);
    expect(await list(two)).toEqual([]);
    await put(two, "Press", back);
    await put(two, "Press", null);
    expect(await list(one)).toEqual([{ exercise_name: "Press", ...chest }]);
  });

  it("follows a rename, and a merge keeps the row of the name that stays", async () => {
    const agent = await signedIn(alice);
    for (const [day_type, exercise_name, works] of [[1, "Press", chest], [1, "Pull", chest], [2, "Cable Pull", back]] as const) {
      await agent.post("/api/exercises").send({ day_type, exercise_name });
      await put(agent, exercise_name, { main: [...works.main], also: [...works.also] });
    }
    await agent.post("/api/exercises/rename").send({ old_name: "Press", day_type: 1, new_name: "Machine Press" });
    await agent.post("/api/exercises/rename").send({ old_name: "Pull", day_type: 1, new_name: "Cable Pull" });
    expect(await list(agent)).toEqual([
      { exercise_name: "Cable Pull", ...back },
      { exercise_name: "Machine Press", ...chest },
    ]);
  });

  // With no row, a name the app can read is answered by the guess. One it can't is not answered at all.
  it("doesn't give a merged lift's answer to a name that has the app's guess", async () => {
    const agent = await signedIn(alice);
    for (const [day_type, exercise_name] of [[1, "Machine 4"], [2, "Leg Curl"], [1, "Machine 5"], [2, "The Big One"]] as const) {
      await agent.post("/api/exercises").send({ day_type, exercise_name });
    }
    await put(agent, "Machine 4", back);
    await put(agent, "Machine 5", back);
    await agent.post("/api/exercises/rename").send({ old_name: "Machine 4", day_type: 1, new_name: "Leg Curl" });
    await agent.post("/api/exercises/rename").send({ old_name: "Machine 5", day_type: 1, new_name: "The Big One" });
    expect(await list(agent)).toEqual([{ exercise_name: "The Big One", ...back }]);
    // Nothing else was called that, so this is one lift under a new name.
    await agent.post("/api/exercises/rename").send({ old_name: "The Big One", day_type: 2, new_name: "Hack Squat" });
    expect(await list(agent)).toEqual([{ exercise_name: "Hack Squat", ...back }]);
  });
});
