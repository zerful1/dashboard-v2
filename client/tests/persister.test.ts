import { describe, it, expect, vi, afterEach } from "vitest";

const saved = { timestamp: 1, buster: "", clientState: { mutations: [], queries: [] } };

/** The module reads storage as it loads, so each test loads it afresh. */
const load = async () => {
  vi.resetModules();
  return (await import("../src/lib/persister")).persister;
};

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("persister", () => {
  it("saves the query cache where storage works", async () => {
    const persister = await load();
    void persister.persistClient(saved);
    await vi.waitFor(() => expect(window.localStorage.getItem("dashboard-query-cache")).not.toBeNull(), { timeout: 3000 });
  });

  it("loads, and keeps nothing, where the browser refuses site data", async () => {
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new DOMException("The operation is insecure.", "SecurityError");
    });
    const persister = await load();
    await persister.persistClient(saved);
    expect(await persister.restoreClient()).toBeUndefined();
    await persister.removeClient();
  });
});
