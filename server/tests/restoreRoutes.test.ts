import { describe, it, expect } from "vitest";
import { gzipSync } from "node:zlib";
import request from "supertest";
import type { ExportFile } from "@dashboard/shared";
import { createApp } from "../src/app";
import { pool } from "../src/db/pool";
import { T } from "../src/config";
import { exportUserData } from "../src/repositories/export";
import { findUserByEmail } from "../src/repositories/users";

const app = createApp();
const alice = { email: "alice@example.com", password: "correct-horse-9" };
const bob = { email: "bob@example.com", password: "correct-horse-9" };

const COULDNT = "This file couldn't be restored. Nothing was changed.";
const VERSION = "This download is from a different version of the app.";

async function signedIn(who: typeof alice) {
  const agent = request.agent(app);
  await agent.post("/api/auth/register").send(who).expect(201);
  return { agent, id: (await findUserByEmail(who.email))!.id };
}

/** Alice's download, taken while she had one weigh-in, which is then deleted. */
async function aliceMissingAWeighIn() {
  const a = await signedIn(alice);
  await a.agent.post("/api/weight").send({ date: "2026-10-01", weight_kg: 79.4 }).expect(201);
  const file = await exportUserData(a.id);
  await pool.query(`DELETE FROM ${T.bodyWeight} WHERE user_id = $1`, [a.id]);
  return { ...a, file };
}

const weighIns = async (userId: string) =>
  (await pool.query(`SELECT count(*)::int AS n FROM ${T.bodyWeight} WHERE user_id = $1`, [userId])).rows[0].n as number;

const gz = (file: unknown) => gzipSync(JSON.stringify(file));

function send(agent: ReturnType<typeof request.agent>, path: string, body: Buffer | string, gzipped = true) {
  // serialize: superagent would otherwise JSON-encode a Buffer sent as application/json.
  const req = agent.post(path).set("Content-Type", "application/json").serialize((b: unknown) => b as string);
  if (gzipped) req.set("Content-Encoding", "gzip");
  return req.send(body);
}

describe("POST /api/restore/preview and /api/restore", () => {
  it("previews without writing, then restores", async () => {
    const a = await aliceMissingAWeighIn();
    const preview = await send(a.agent, "/api/restore/preview", gz(a.file)).expect(200);
    expect(preview.body.added.body_weight).toBe(1);
    expect(await weighIns(a.id)).toBe(0);

    const done = await send(a.agent, "/api/restore", gz(a.file)).expect(200);
    expect(done.body.added).toEqual(preview.body.added);
    expect(await weighIns(a.id)).toBe(1);
  });

  it("takes a plain JSON body too", async () => {
    const a = await aliceMissingAWeighIn();
    await send(a.agent, "/api/restore", JSON.stringify(a.file), false).expect(200);
    expect(await weighIns(a.id)).toBe(1);
  });

  // The global parser stops at 1 MB; a long-kept download passes that once unpacked.
  it("restores a file over 1 MB once unpacked", async () => {
    const a = await aliceMissingAWeighIn();
    const big = { ...a.file, padding: ["x".repeat(1_500_000)] };
    await send(a.agent, "/api/restore", gz(big)).expect(200);
    expect(await weighIns(a.id)).toBe(1);
  });

  // Downloads made before the media tables were dropped carry these, empty.
  it("ignores an old download's media keys", async () => {
    const a = await aliceMissingAWeighIn();
    const old = { ...a.file, tables: { ...a.file.tables, media: [], media_seasons: [], progress_photos: [] } };
    const res = await send(a.agent, "/api/restore", gz(old)).expect(200);
    expect(res.body.added.body_weight).toBe(1);
  });

  it("refuses another account's file", async () => {
    const a = await aliceMissingAWeighIn();
    const b = await signedIn(bob);
    const res = await send(b.agent, "/api/restore", gz(a.file)).expect(400);
    expect(res.body.message).toBe("This download belongs to another account.");
    expect(await weighIns(b.id)).toBe(0);
  });

  it("matches the email ignoring case", async () => {
    const a = await aliceMissingAWeighIn();
    const shouty: ExportFile = { ...a.file, account: { ...a.file.account, email: alice.email.toUpperCase() } };
    await send(a.agent, "/api/restore", gz(shouty)).expect(200);
  });

  it("refuses a different version", async () => {
    const a = await aliceMissingAWeighIn();
    const res = await send(a.agent, "/api/restore", gz({ ...a.file, version: 2 })).expect(400);
    expect(res.body.message).toBe(VERSION);
  });

  it("refuses a file that isn't a download", async () => {
    const a = await aliceMissingAWeighIn();
    const res = await send(a.agent, "/api/restore/preview", gz({ ...a.file, format: "x" })).expect(400);
    expect(res.body.message).toBe(COULDNT);
  });

  // The parser skips a body that isn't JSON, which then isn't "a different version".
  it("refuses a body that isn't JSON the same way", async () => {
    const a = await aliceMissingAWeighIn();
    const res = await a.agent.post("/api/restore/preview").set("Content-Type", "text/plain").send(JSON.stringify(a.file));
    expect(res.status).toBe(400);
    expect(res.body.message).toBe(COULDNT);
  });

  it("answers a bad row with nothing changed", async () => {
    const a = await aliceMissingAWeighIn();
    const bad = structuredClone(a.file);
    bad.tables.body_weight![0]!.weight_kg = 0;
    const res = await send(a.agent, "/api/restore", gz(bad)).expect(400);
    expect(res.body.message).toBe(COULDNT);
    expect(await weighIns(a.id)).toBe(0);
  });

  it("answers broken gzip the same way", async () => {
    const a = await aliceMissingAWeighIn();
    const res = await send(a.agent, "/api/restore", Buffer.from("not gzip at all")).expect(400);
    expect(res.body.message).toBe(COULDNT);
  });

  it("answers a file nested too deep to read the same way", async () => {
    const a = await aliceMissingAWeighIn();
    const deep = "[".repeat(100_000) + "]".repeat(100_000);
    const file = JSON.stringify({ ...a.file, tables: { body_weight: [{ notes: "deep" }] } }).replace('"deep"', deep);
    const res = await send(a.agent, "/api/restore", file, false).expect(400);
    expect(res.body.message).toBe(COULDNT);
  });

  it("answers tables that aren't lists of rows the same way", async () => {
    const a = await aliceMissingAWeighIn();
    const res = await send(a.agent, "/api/restore", gz({ ...a.file, tables: { body_weight: "nope" } })).expect(400);
    expect(res.body.message).toBe(COULDNT);
  });

  it("needs a session", async () => {
    await send(request.agent(app), "/api/restore/preview", gz({})).expect(401);
  });

  it("gives the demo 403", async () => {
    const agent = request.agent(app);
    await agent.post("/api/auth/demo").expect(200);
    await send(agent, "/api/restore/preview", gz({})).expect(403);
    await send(agent, "/api/restore", gz({})).expect(403);
  });
});

describe("restoring the split, the exercises and the body details", () => {
  const SPLIT = {
    days: [
      { day_type: 1, label: "Chest" },
      { day_type: 2, label: "Back" },
    ],
    week: [1, 2, "rest", 1, 2, "rest", "rest"],
  };
  const OWN_SPLIT = { days: [{ day_type: 1, label: "Arms" }], week: [1, "rest", "rest", "rest", "rest", "rest", "rest"] };
  const DETAILS = { height_cm: 181, birth_year: 1994, sex: "male", activity_level: "moderate" };

  type Agent = ReturnType<typeof request.agent>;

  const add = (agent: Agent, day_type: number, exercise_name: string) => agent.post("/api/exercises").send({ day_type, exercise_name }).expect(201);
  const exercises = async (userId: string) =>
    (await pool.query(`SELECT day_type, exercise_name, sort_order FROM ${T.exercises} WHERE user_id = $1 ORDER BY 1, 3`, [userId])).rows;
  const profile = async (userId: string) =>
    (await pool.query(`SELECT height_cm::float, birth_year, sex, activity_level, timezone, map_body FROM ${T.profiles} WHERE user_id = $1`, [userId]))
      .rows[0];
  const splits = async (userId: string) =>
    (await pool.query(`SELECT config FROM ${T.workoutSplit} WHERE user_id = $1`, [userId])).rows.map((r) => r.config);

  /** Alice's download, taken before she deletes the account and registers again. */
  async function aliceStartingAgain() {
    const a = await signedIn(alice);
    await a.agent.patch("/api/profile").send({ ...DETAILS, timezone: "Asia/Tokyo", map_body: "female" }).expect(200);
    await a.agent.put("/api/split").send(SPLIT).expect(200);
    await add(a.agent, 1, "Bench Press");
    await add(a.agent, 1, "Cable Fly");
    await add(a.agent, 2, "Lat Pulldown");
    const file = await exportUserData(a.id);
    const had = await exercises(a.id);
    await a.agent.delete("/api/profile").send({ password: alice.password }).expect(204);
    return { ...(await signedIn(alice)), file, had };
  }

  const restore = async (agent: Agent, file: unknown) => (await send(agent, "/api/restore", gz(file)).expect(200)).body;

  it("brings all three back to a new account, as the preview said", async () => {
    const a = await aliceStartingAgain();
    const preview = await send(a.agent, "/api/restore/preview", gz(a.file)).expect(200);
    expect(preview.body.added).toMatchObject({ profiles: 4, workout_split: 1, exercises: 3 });
    expect(preview.body.kept).toEqual([]);
    expect(await splits(a.id)).toEqual([]);
    expect(await exercises(a.id)).toEqual([]);
    expect((await profile(a.id)).height_cm).toBeNull();

    expect(await restore(a.agent, a.file)).toEqual(preview.body);
    expect(await splits(a.id)).toEqual([SPLIT]);
    expect(await exercises(a.id)).toEqual(a.had);
    // The time zone and the drawing are this account's to choose.
    expect(await profile(a.id)).toEqual({ ...DETAILS, timezone: "Europe/London", map_body: null });
    expect((await restore(a.agent, a.file)).kept).toEqual([]);
  });

  it("keeps the account's own split, exercises and details, and says which stood in the way", async () => {
    const a = await aliceStartingAgain();
    await a.agent.patch("/api/profile").send({ height_cm: 170 }).expect(200);
    await a.agent.put("/api/split").send(OWN_SPLIT).expect(200);
    await add(a.agent, 1, "Curl");

    const body = await restore(a.agent, a.file);
    expect(body.added).toMatchObject({ profiles: 3, workout_split: 0, exercises: 0 });
    expect(body.kept).toEqual(["workout_split", "exercises", "profiles"]);
    expect(await splits(a.id)).toEqual([OWN_SPLIT]);
    expect((await exercises(a.id)).map((e) => e.exercise_name)).toEqual(["Curl"]);
    expect(await profile(a.id)).toMatchObject({ height_cm: 170, birth_year: 1994 });
  });

  it("names only the one that differs", async () => {
    const a = await aliceStartingAgain();
    await a.agent.put("/api/split").send(SPLIT).expect(200);
    await add(a.agent, 2, "Row");
    expect((await restore(a.agent, a.file)).kept).toEqual(["exercises"]);
  });

  it("takes an older download that names none of them", async () => {
    const a = await aliceStartingAgain();
    const { profiles, workout_split: _s, exercises: _e, ...rest } = a.file.tables;
    const bare = profiles!.map(({ height_cm: _h, birth_year: _b, sex: _x, activity_level: _a, ...p }) => p);
    const body = await restore(a.agent, { ...a.file, tables: { ...rest, profiles: bare } });
    expect(body.added).toMatchObject({ profiles: 0, workout_split: 0, exercises: 0 });
    expect(body.kept).toEqual([]);
  });

  it("writes to the signed-in account, whoever the file names", async () => {
    const b = await signedIn(bob);
    const a = await aliceStartingAgain();
    const theirs = structuredClone(a.file);
    for (const t of ["profiles", "workout_split", "exercises"] as const) for (const r of theirs.tables[t]!) r.user_id = b.id;

    expect((await restore(a.agent, theirs)).added).toMatchObject({ profiles: 4, workout_split: 1, exercises: 3 });
    expect(await splits(b.id)).toEqual([]);
    expect(await exercises(b.id)).toEqual([]);
    expect((await profile(b.id)).height_cm).toBeNull();
    expect(await exercises(a.id)).toEqual(a.had);
  });

  // The database takes these names, so an account's own download may hold them.
  it("holds an exercise only to what the database checks", async () => {
    const a = await aliceStartingAgain();
    const own = structuredClone(a.file);
    own.tables.exercises![0]!.exercise_name = "x".repeat(200);
    expect((await restore(a.agent, own)).added.exercises).toBe(3);
  });

  type Spoil = (tables: ExportFile["tables"]) => void;
  const BAD: [string, Spoil][] = [
    ["a height no one has", (t) => (t.profiles![0]!.height_cm = 9999)],
    ["a birth year in the future", (t) => (t.profiles![0]!.birth_year = 3000)],
    ["a sex the app has none of", (t) => (t.profiles![0]!.sex = "other")],
    ["a split with no days", (t) => (t.workout_split![0]!.config = { days: [], week: [] })],
    ["a split naming a day it lacks", (t) => (t.workout_split![0]!.config = { ...SPLIT, week: [9, 2, "rest", 1, 2, "rest", "rest"] })],
    ["a split with no config", (t) => delete t.workout_split![0]!.config],
    ["an exercise with no place", (t) => delete t.exercises![0]!.sort_order],
    ["an exercise on no day", (t) => (t.exercises![0]!.day_type = "Chest")],
  ];

  it.each(BAD)("refuses %s, changing nothing", async (_, spoil) => {
    const a = await aliceStartingAgain();
    const bad = structuredClone(a.file);
    spoil(bad.tables);
    const res = await send(a.agent, "/api/restore", gz(bad)).expect(400);
    expect(res.body.message).toBe(COULDNT);
    expect(await splits(a.id)).toEqual([]);
    expect(await exercises(a.id)).toEqual([]);
    expect((await profile(a.id)).height_cm).toBeNull();
  });
});
