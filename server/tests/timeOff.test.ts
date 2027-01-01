import { describe, it, expect } from "vitest";
import request from "supertest";
import type { HabitSummary, TimeOff } from "@dashboard/shared";
import { createApp } from "../src/app";
import { exportUserData } from "../src/repositories/export";
import { restoreUserData } from "../src/repositories/restore";
import { deleteTimeOff, listTimeOff, updateTimeOff } from "../src/repositories/timeOff";
import { findUserByEmail } from "../src/repositories/users";

const app = createApp();
const alice = { email: "alice@example.com", password: "correct-horse-9" };
const bob = { email: "bob@example.com", password: "correct-horse-9" };

async function signedIn(who: typeof alice) {
  const agent = request.agent(app);
  await agent.post("/api/auth/register").send(who);
  return { agent, id: (await findUserByEmail(who.email))!.id };
}
const HOLIDAY = { start_date: "2026-08-08", end_date: "2026-08-16", reason: "Holiday" };

describe("time off", () => {
  it("adds, changes and removes it, with the reason optional", async () => {
    const { agent } = await signedIn(alice);
    const added = await agent.post("/api/time-off").send({ start_date: "2026-08-08", end_date: "2026-08-16", reason: "  " });
    expect(added.status).toBe(201);
    expect(added.body).toMatchObject({ start_date: "2026-08-08", end_date: "2026-08-16", reason: null });
    const { id } = added.body as TimeOff;
    // Its own days are not an overlap.
    const changed = await agent.put(`/api/time-off/${id}`).send({ ...HOLIDAY, end_date: "2026-08-17" });
    expect(changed.body).toMatchObject({ id, end_date: "2026-08-17", reason: "Holiday" });
    expect((await agent.get("/api/time-off")).body).toHaveLength(1);
    expect((await agent.delete(`/api/time-off/${id}`)).status).toBe(204);
    expect((await agent.get("/api/time-off")).body).toEqual([]);
    expect((await agent.delete(`/api/time-off/${id}`)).status).toBe(404);
  });

  it("refuses days already off, a last day before the first, a year and more, and a long reason", async () => {
    const { agent } = await signedIn(alice);
    await agent.post("/api/time-off").send(HOLIDAY);
    const clash = await agent.post("/api/time-off").send({ start_date: "2026-08-16", end_date: "2026-08-20" });
    expect([clash.status, clash.body.message]).toEqual([409, "Some of those days are already time off"]);
    const next = await agent.post("/api/time-off").send({ start_date: "2026-08-17", end_date: "2026-08-20" });
    expect(next.status).toBe(201);
    expect((await agent.put(`/api/time-off/${next.body.id}`).send({ start_date: "2026-08-15", end_date: "2026-08-20" })).status).toBe(409);
    expect((await agent.post("/api/time-off").send({ start_date: "2026-09-02", end_date: "2026-09-01" })).status).toBe(400);
    expect((await agent.post("/api/time-off").send({ start_date: "2024-01-01", end_date: "2025-01-01" })).status).toBe(400);
    expect((await agent.post("/api/time-off").send({ start_date: "2026-09-01", end_date: "2026-09-01", reason: "x".repeat(25) })).status).toBe(400);
  });

  it("belongs to one user", async () => {
    const a = await signedIn(alice);
    const b = await signedIn(bob);
    const { id } = (await a.agent.post("/api/time-off").send(HOLIDAY)).body as TimeOff;
    expect(await listTimeOff(b.id)).toEqual([]);
    expect(await updateTimeOff(b.id, id, { ...HOLIDAY, reason: "Mine" })).toBeNull();
    expect(await deleteTimeOff(b.id, id)).toBe(false);
    // The same days are free for someone else.
    expect((await b.agent.post("/api/time-off").send(HOLIDAY)).status).toBe(201);
    expect((await listTimeOff(a.id))[0]).toMatchObject({ id, reason: "Holiday" });
    expect((await request(app).get("/api/time-off")).status).toBe(401);
  });

  it("carries a habit's streak across, in the list and in its month", async () => {
    const { agent } = await signedIn(alice);
    const habit = (await agent.post("/api/habits").send({ name: "Read" })).body as HabitSummary;
    for (const d of ["2026-08-06", "2026-08-07", "2026-08-17"]) await agent.put(`/api/habits/${habit.id}/days/${d}`).send();
    const read = async () => [
      ((await agent.get("/api/habits?today=2026-08-17")).body as HabitSummary[])[0]!.streak,
      (await agent.get(`/api/habits/${habit.id}/days?month=2026-08&today=2026-08-17`)).body.best,
    ];
    expect(await read()).toEqual([1, 2]);
    await agent.post("/api/time-off").send(HOLIDAY);
    expect(await read()).toEqual([3, 3]);
  });

  it("lowers the week's session target in the review", async () => {
    const { agent } = await signedIn(alice);
    const target = async () => (await agent.get("/api/insights/review?week=2026-08-10")).body.trainingTarget as number;
    expect(await target()).toBe(5);
    await agent.post("/api/time-off").send({ start_date: "2026-08-10", end_date: "2026-08-11" });
    expect(await target()).toBe(3);
  });

  it("is in the download and comes back from it, once", async () => {
    const { agent, id } = await signedIn(alice);
    const added = (await agent.post("/api/time-off").send(HOLIDAY)).body as TimeOff;
    const { tables } = await exportUserData(id);
    await agent.delete(`/api/time-off/${added.id}`);
    expect((await restoreUserData(id, tables, { dryRun: false })).added.time_off).toBe(1);
    expect((await restoreUserData(id, tables, { dryRun: false })).added.time_off).toBe(0);
    expect(await listTimeOff(id)).toMatchObject([HOLIDAY]);
  });
});
