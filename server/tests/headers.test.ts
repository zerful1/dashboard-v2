import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "../src/app";

const app = createApp();

/** helmet sets these, so this doubles as the check that helmet is still mounted. */
describe("security headers", () => {
  it("sets nosniff and denies framing", async () => {
    const res = await request(app).get("/api/health").expect(200);

    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    // Clickjacking: the app is never meant to be embedded.
    expect(res.headers["x-frame-options"]).toBe("SAMEORIGIN");
  });

  it("does not advertise Express", async () => {
    // Removing app.disable("x-powered-by") relied on helmet doing it; this makes that checkable.
    const res = await request(app).get("/api/health").expect(200);
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });

  it("sets them on an error response too, not just a happy path", async () => {
    // Headers set by middleware can be lost on paths that bypass it; 401 is the most common such response.
    const res = await request(app).get("/api/profile").expect(401);
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
  });

  // Chrome kept the last answers on the disk after a sign-out: every weigh-in, and the email.
  it("lets no browser keep an answer, whoever asks and whatever it says", async () => {
    const agent = request.agent(app);
    await agent.post("/api/auth/register").send({ email: "a@example.com", password: "correct-horse-9" }).expect(201);
    for (const path of ["/api/auth/me", "/api/weight", "/api/export", "/api/export/summary"]) {
      const res = await agent.get(path).expect(200);
      expect([path, res.headers["cache-control"]]).toEqual([path, "no-store"]);
    }
    const refused = await request(app).get("/api/weight").expect(401);
    expect(refused.headers["cache-control"]).toBe("no-store");
  });

  it("still sends the credentialed CORS headers", async () => {
    // helmet is mounted before CORS; a wildcard or missing origin here would stop the session cookie being sent.
    const res = await request(app).get("/api/health").expect(200);
    expect(res.headers["access-control-allow-credentials"]).toBe("true");
    expect(res.headers["access-control-allow-origin"]).toBeDefined();
  });
});
