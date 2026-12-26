import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { render, waitFor } from "@testing-library/react";
import { QueryClient, dehydrate } from "@tanstack/react-query";
import * as apiModule from "../src/lib/api";

beforeEach(() => window.localStorage.clear());
afterEach(() => vi.restoreAllMocks());

/** The copy on disk is written up to a second late, so one saved just before the app closed can lack the last entry. */
describe("a cache restored from disk", () => {
  it("is asked for again, however new it says it is", async () => {
    const buster = /buster: "(\w+)"/.exec(readFileSync("src/App.tsx", "utf8"))![1];
    const old = new QueryClient();
    old.setQueryData(["profile", "u1"], { user_id: "u1", timezone: "Asia/Tokyo", updated_at: "", height_cm: null, birth_year: null, sex: null, activity_level: null });
    window.localStorage.setItem("dashboard-query-cache", JSON.stringify({ buster, timestamp: Date.now(), clientState: dehydrate(old) }));
    window.history.replaceState(null, "", "/settings");
    const asked: string[] = [];
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
      asked.push(path);
      if (path === "/api/auth/me") return { id: "u1", email: "a@b.com", demo: false } as never;
      throw new Error(`unmocked path: ${path}`);
    });
    // Loaded only now: the router takes its address as it is loaded.
    const { App } = await import("../src/App");
    const { container } = render(<App />);
    // Shown from disk at once.
    await waitFor(() => expect(container.querySelector("select")).toHaveValue("Asia/Tokyo"), { timeout: 5000 });
    await waitFor(() => expect(asked).toContain("/api/profile"));
  }, 15_000);
});
