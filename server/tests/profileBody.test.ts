import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "../src/app";

const app = createApp();
const alice = { email: "alice@example.com", password: "correct-horse-9" };

describe("profile body details", () => {
  it("saves them and returns them", async () => {
    const agent = request.agent(app);
    await agent.post("/api/auth/register").send(alice);
    const res = await agent
      .patch("/api/profile")
      .send({ height_cm: 180, birth_year: 1996, sex: "male", activity_level: "moderate" })
      .expect(200);
    expect(res.body).toMatchObject({ height_cm: 180, birth_year: 1996, sex: "male", activity_level: "moderate" });
    expect((await agent.get("/api/profile")).body.height_cm).toBe(180);
  });

  it("leaves unmentioned details alone", async () => {
    const agent = request.agent(app);
    await agent.post("/api/auth/register").send(alice);
    await agent.patch("/api/profile").send({ height_cm: 180 }).expect(200);
    const res = await agent.patch("/api/profile").send({ sex: "female" }).expect(200);
    expect(res.body).toMatchObject({ height_cm: 180, sex: "female", birth_year: null });
  });

  it("rejects values the formula cannot use", async () => {
    const agent = request.agent(app);
    await agent.post("/api/auth/register").send(alice);
    await agent.patch("/api/profile").send({ height_cm: 90 }).expect(400);
    await agent.patch("/api/profile").send({ sex: "other" }).expect(400);
    await agent.patch("/api/profile").send({ activity_level: "athlete" }).expect(400);
  });

  // A body detail could be changed but never cleared.
  it("clears a body detail sent as null, and leaves the ones not mentioned", async () => {
    const agent = request.agent(app);
    await agent.post("/api/auth/register").send({ email: "clear@example.com", password: "correct-horse-9" }).expect(201);
    await agent.patch("/api/profile").send({ height_cm: 180, birth_year: 1996, sex: "male", activity_level: "moderate" }).expect(200);
    const res = await agent.patch("/api/profile").send({ height_cm: null, sex: null }).expect(200);
    expect(res.body).toMatchObject({ height_cm: null, sex: null, birth_year: 1996, activity_level: "moderate" });
  });
});

describe("profile map body", () => {
  it("saves it, leaves it alone when unmentioned, and clears it with null", async () => {
    const agent = request.agent(app);
    await agent.post("/api/auth/register").send(alice);
    expect((await agent.get("/api/profile")).body.map_body).toBeNull();
    const res = await agent.patch("/api/profile").send({ map_body: "female" }).expect(200);
    expect(res.body).toMatchObject({ map_body: "female", sex: null });
    expect((await agent.patch("/api/profile").send({ sex: "male" }).expect(200)).body.map_body).toBe("female");
    expect((await agent.patch("/api/profile").send({ map_body: null }).expect(200)).body).toMatchObject({ map_body: null, sex: "male" });
  });

  it("rejects a body it cannot draw", async () => {
    const agent = request.agent(app);
    await agent.post("/api/auth/register").send(alice);
    const res = await agent.patch("/api/profile").send({ map_body: "other" }).expect(400);
    // The column's CHECK is a 400 too, so only the field's name shows the route refused it.
    expect(res.body.details).toHaveProperty("map_body");
  });
});
