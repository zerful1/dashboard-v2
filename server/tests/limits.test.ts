import { describe, it, expect } from "vitest";
import request from "supertest";
import { LIMITS, MAX_DAY_EXERCISES, MAX_SETS } from "@dashboard/shared";
import { createApp } from "../src/app";
import { pool } from "../src/db/pool";
import { T } from "../src/config";
import { findUserByEmail } from "../src/repositories/users";

const app = createApp();
const alice = { email: "alice@example.com", password: "correct-horse-9" };

async function signedIn() {
  const agent = request.agent(app);
  await agent.post("/api/auth/register").send(alice);
  return agent;
}

const date = "2026-12-20";
const set = { date, day_type: 1, exercise_name: "Squat", set_number: 1, weight_kg: 100, reps: 5 };
const cardio = { date, day_type: 1, exercise: "Treadmill" };
const target = { effective_from: date, goal_mode: "cut", calories: 2000, protein_g: 150, fat_g: 60, carbs_g: 200 };
const food = { date, name: "Oats", quantity: 100, unit: "g", calories: 150, protein_g: 5, fat_g: 3, carbs_g: 27 };

/** A toast shows the message, so it has to say which box and how far it may go. */
describe("a refused value is named, with its limit", () => {
  it("on every form that sends one", async () => {
    const agent = await signedIn();
    const refused: [string, object, string][] = [
      ["/api/workouts/sets", { ...set, weight_kg: 575 }, "Weight: up to 500"],
      ["/api/workouts/sets", { ...set, weight_kg: "100" }, "Weight: numbers only"],
      ["/api/workouts/sets", { ...set, reps: 250 }, "Reps: up to 200"],
      ["/api/workouts/sets", { ...set, reps: 0 }, "Reps: 1 or more"],
      ["/api/workouts/sets", { ...set, reps: 8.5 }, "Reps: whole numbers only"],
      ["/api/workouts/sets", { ...set, set_number: MAX_SETS + 1 }, "Set number: up to 20"],
      ["/api/workouts/sets", { ...set, exercise_name: "x".repeat(81) }, "Exercise name: up to 80 characters"],
      ["/api/workouts/sets", { ...set, exercise_name: " " }, "Exercise name is empty"],
      ["/api/exercises", { day_type: 1 }, "Exercise name is missing"],
      ["/api/exercises/reorder", { day_type: 1, ordered_ids: ["nonsense"] }, "Ordered ids: not understood"],
      ["/api/cardio", { ...cardio, distance_miles: 1001 }, "Distance: up to 1,000"],
      ["/api/cardio", { ...cardio, duration_minutes: -30 }, "Duration: 0 or more"],
      ["/api/cardio", { ...cardio, calories_burned: 10_001 }, "Calories burned: up to 10,000"],
      ["/api/weight", { date, weight_kg: 0 }, "Weight: above 0"],
      ["/api/goals/lifts", { exercise_name: "Squat", target_kg: 800 }, "Target: up to 500"],
      ["/api/nutrition/targets", { ...target, calories: 25500 }, "Calories: up to 10,000"],
      ["/api/nutrition/targets", { ...target, carbs_g: 1501 }, "Carbs: up to 1,500"],
      ["/api/nutrition/diary", { ...food, quantity: 100_001 }, "Quantity: up to 100,000"],
      ["/api/nutrition/diary", { ...food, protein_g: 5001 }, "Protein: up to 5,000"],
      ["/api/nutrition/diary", { ...food, salt_g: 1001 }, "Salt: up to 1,000"],
    ];
    for (const [path, body, message] of refused) {
      const res = await agent.post(path).send(body);
      expect([res.status, res.body.message], message).toEqual([400, message]);
      expect(Object.values(res.body.details)).toContain(message);
    }
  });

  it("and the largest allowed is taken", async () => {
    const agent = await signedIn();
    await agent.post("/api/workouts/sets").send({ ...set, weight_kg: LIMITS.setKg.max, reps: LIMITS.reps.max, set_number: MAX_SETS }).expect(201);
    await agent.post("/api/cardio").send({ ...cardio, distance_miles: 1000, duration_minutes: 1000, calories_burned: 10_000 }).expect(201);
    await agent.post("/api/nutrition/targets").send({ ...target, calories: 10_000, protein_g: 0 }).expect(201);
    await agent.post("/api/nutrition/diary").send({ ...food, quantity: 100_000, calories: 20_000, protein_g: 5000, salt_g: 1000 }).expect(201);
    await agent.post("/api/weight").send({ date, weight_kg: 500 }).expect(201);
  });
});

it("puts back a deleted cardio entry from before its limits", async () => {
  const agent = await signedIn();
  const session = { date, day_type: 1, day_name: "Push", created_at: `${date}T10:00:00.000Z` };
  const old = { id: "6f1c1f5e-3f0a-4c55-9f0e-0d6f8a1b2c3d", created_at: `${date}T10:00:00.000Z`, exercise: "Rower", distance_miles: 5000, speed: 2000, incline: null, duration_minutes: 20, calories_burned: 200 };
  const res = await agent.post("/api/cardio/undo-delete").send({ ...old, session }).expect(201);
  expect(res.body).toMatchObject({ exercise: "Rower", distance_miles: 5000, speed: 2000 });
});

describe("a day of many exercises", () => {
  async function fill(n: number) {
    const agent = await signedIn();
    const { id } = (await findUserByEmail(alice.email))!;
    await pool.query(
      `INSERT INTO ${T.exercises} (user_id, day_type, exercise_name, sort_order) SELECT $1, 1, 'Lift ' || i, i FROM generate_series(1, $2::int) i`,
      [id, n],
    );
    return agent;
  }
  const names = (n: number) => Array.from({ length: n }, (_, i) => `name=${encodeURIComponent(`Lift ${i + 1}`)}`).join("&");

  it("still has its last times, all asked for at once", async () => {
    const agent = await fill(60);
    await agent.post("/api/workouts/sets").send({ ...set, exercise_name: "Lift 60" }).expect(201);
    const res = await agent.get(`/api/workouts/last-times?before=2026-12-25&${names(60)}`).expect(200);
    expect(Object.keys(res.body)).toEqual(["Lift 60"]);
  });

  it("stops at the most that can be put in order", async () => {
    const agent = await fill(MAX_DAY_EXERCISES);
    const res = await agent.post("/api/exercises").send({ day_type: 1, exercise_name: "One more" }).expect(409);
    expect(res.body.message).toBe("A day can have up to 200 exercises");
    await agent.post("/api/exercises").send({ day_type: 2, exercise_name: "One more" }).expect(201);
  });
});
