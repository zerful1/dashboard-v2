import { describe, it, expect } from "vitest";
import request from "supertest";
import type { HabitSummary, YearDays } from "@dashboard/shared";
import { createApp } from "../src/app";

const app = createApp();
async function signedIn(email: string) {
  const agent = request.agent(app);
  await agent.post("/api/auth/register").send({ email, password: "correct-horse-9" });
  return agent;
}

describe("GET /api/year", () => {
  it("gives each day's sessions, calories and habits done, for the caller alone", async () => {
    const alice = await signedIn("alice@example.com");
    const bob = await signedIn("bob@example.com");
    await alice.post("/api/workouts/sets").send({ date: "2026-08-10", day_type: 3, exercise_name: "Bench Press", set_number: 1, weight_kg: 60, reps: 10, is_bodyweight: false });
    for (const calories of [300, 450]) {
      await alice.post("/api/nutrition/diary").send({ date: "2026-08-11", name: "Oats", quantity: 100, unit: "g", calories, protein_g: 10, fat_g: 5, carbs_g: 50 });
    }
    for (const name of ["Read", "Stretch"]) {
      const { id } = (await alice.post("/api/habits").send({ name })).body as HabitSummary;
      await alice.put(`/api/habits/${id}/days/2026-08-12`).send();
    }
    const ask = "/api/year?from=2026-01-01&to=2026-08-31";
    const mine = (await alice.get(ask)).body as YearDays;
    expect(mine.sessions).toMatchObject([{ date: "2026-08-10", sets: 1, volume_kg: 600 }]);
    expect(mine.food).toEqual([{ date: "2026-08-11", calories: 750 }]);
    expect(mine.habits).toEqual([{ date: "2026-08-12", done: 2 }]);
    expect((await bob.get(ask)).body).toEqual({ sessions: [], food: [], habits: [] });
  });

  it("refuses a caller who isn't signed in, dates the wrong way round and more than two years", async () => {
    expect((await request(app).get("/api/year?from=2026-01-01&to=2026-08-31")).status).toBe(401);
    const agent = await signedIn("alice@example.com");
    expect((await agent.get("/api/year?from=2026-08-31&to=2026-01-01")).status).toBe(400);
    expect((await agent.get("/api/year?from=2020-01-01&to=2026-01-01")).status).toBe(400);
  });
});
