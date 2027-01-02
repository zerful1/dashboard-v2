import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "../src/app";
import { pool } from "../src/db/pool";
import { T } from "../src/config";

const app = createApp();
const alice = { email: "alice@example.com", password: "correct-horse-9" };

const sessions = async () => (await pool.query(`SELECT count(*)::int AS n FROM ${T.session}`)).rows[0].n as number;

async function signedIn() {
  const agent = request.agent(app);
  await agent.post("/api/auth/register").send(alice).expect(201);
  return agent;
}

describe("a write another site sends", () => {
  it.each(["/api/auth/logout", "/api/auth/demo"])("is refused at %s, with no cookie and the session untouched", async (path) => {
    const agent = await signedIn();
    const before = await sessions();
    const res = await agent.post(path).set("Sec-Fetch-Site", "cross-site").expect(403);
    expect(res.headers["set-cookie"]).toBeUndefined();
    expect(await sessions()).toBe(before);
    expect((await agent.get("/api/auth/me").expect(200)).body.email).toBe(alice.email);
  });

  it.each(["put", "patch", "delete"] as const)("is refused as a %s too", async (method) => {
    await request(app)[method]("/api/split").set("Sec-Fetch-Site", "cross-site").expect(403);
  });

  it.each(["same-origin", "same-site", "none", undefined])("passes when the header says %s", async (site) => {
    for (const path of ["/api/auth/logout", "/api/auth/demo"]) {
      const req = request(app).post(path);
      if (site) req.set("Sec-Fetch-Site", site);
      const res = await req;
      expect([200, 204]).toContain(res.status);
    }
  });

  it("can still read: a GET from another site passes", async () => {
    const agent = await signedIn();
    await agent.get("/api/auth/me").set("Sec-Fetch-Site", "cross-site").expect(200);
    await agent.get("/api/health").set("Sec-Fetch-Site", "cross-site").expect(200);
  });
});
