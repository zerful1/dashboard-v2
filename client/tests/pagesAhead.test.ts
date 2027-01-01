import { beforeEach, describe, expect, it, vi } from "vitest";

/** Which pages' code has been asked for: a mock's factory runs when its file is first imported, and only then. */
const asked = vi.hoisted(() => [] as string[]);
vi.mock("@/pages/HomePage", () => (asked.push("home"), { HomePage: () => null }));
vi.mock("@/features/weight/WeightPage", () => (asked.push("weight"), { WeightPage: () => null }));
vi.mock("@/features/gym/GymPage", () => (asked.push("gym"), { GymPage: () => null }));

// The page's code is asked for beside the app's own; asked for once the app has drawn, it came a tenth of a second later on a slow phone.
describe("the open page's code", () => {
  beforeEach(() => {
    asked.length = 0;
  });

  it("is asked for by its address, and no other page's is", async () => {
    const { loadPageAt } = await import("../src/routes");
    loadPageAt("/gym");
    await vi.waitFor(() => expect(asked).toEqual(["gym"]));
    loadPageAt("/");
    await vi.waitFor(() => expect(asked).toEqual(["gym", "home"]));
  });

  it("isn't asked for at an address that is none of the seven", async () => {
    const { loadPageAt, loadPagesAhead } = await import("../src/routes");
    for (const at of ["/login", "/about", "/gym/old", "/toString", ""]) loadPageAt(at);
    await new Promise((r) => setTimeout(r, 20));
    expect(asked).toEqual([]);
    // The one page the test above doesn't ask for.
    void loadPagesAhead();
    await vi.waitFor(() => expect(asked).toContain("weight"));
  });
});
