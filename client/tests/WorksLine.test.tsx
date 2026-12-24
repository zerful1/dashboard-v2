import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import type { ExerciseMuscles, Worked } from "@dashboard/shared";
import { toast } from "sonner";
import { WorksLine } from "../src/features/gym/muscles/WorksLine";
import { createQueryClient } from "../src/lib/queryClient";
import * as apiModule from "../src/lib/api";
import { ApiError } from "../src/lib/api";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/auth/AuthProvider", () => ({ useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }) }));

type Sent = { exercise_name: string; works: Worked | null };

/** By path. What is saved is kept, so it shows in the refetch. A slow one is never answered. */
function mockApi({ start = [], down = () => false, refuse = false, slow = false }: { start?: ExerciseMuscles[]; down?: () => boolean; refuse?: boolean; slow?: boolean } = {}) {
  let kept = start;
  const sent: Sent[] = [];
  vi.spyOn(apiModule, "api").mockImplementation(async (path: string, init?: RequestInit) => {
    if (path === "/api/profile") return { map_body: null } as never;
    if (path !== "/api/exercises/muscles") throw new Error(`unmocked path: ${path}`);
    if (down()) throw new ApiError(400, "down");
    if (init?.method !== "PUT") return kept as never;
    if (refuse) throw new ApiError(400, "No");
    if (slow) return new Promise(() => {}) as never;
    const one = JSON.parse(String(init.body)) as Sent;
    sent.push(one);
    kept = [...kept.filter((k) => k.exercise_name !== one.exercise_name), ...(one.works ? [{ exercise_name: one.exercise_name, ...one.works }] : [])];
    return undefined as never;
  });
  return sent;
}

const show = (exercise = "Pull Ups") => render(<QueryClientProvider client={createQueryClient()}><WorksLine exercise={exercise} /></QueryClientProvider>);
const button = (name: string | RegExp) => screen.findByRole("button", { name });
/** The words in the editor that are on, as they are read out. */
const on = () => within(screen.getByRole("region", { name: "What it works" })).getAllByRole("button")
  .filter((b) => ["true", "mixed"].includes(b.getAttribute("aria-pressed") ?? ""))
  .map((b) => b.getAttribute("aria-label"));

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("what a lift works", () => {
  it("is guessed from its name", async () => {
    mockApi();
    show();
    expect(await button("Works lats. Biceps and upper back help.")).toBeInTheDocument();
  });

  it("is the user's own answer where they gave one, in place of the guess", async () => {
    mockApi({ start: [{ exercise_name: "Pull Ups", main: ["biceps"], also: [] }, { exercise_name: "Dips", main: ["abs"], also: [] }] });
    show();
    expect(await button("Works biceps.")).toBeInTheDocument();
  });

  it("is asked for when the name says nothing, and is nothing once the user says so", async () => {
    mockApi({ start: [{ exercise_name: "Neck Harness", main: [], also: [] }] });
    const { unmount } = show("Burpees");
    expect(await button("Say what this works")).toBeInTheDocument();
    unmount();
    show("Neck Harness");
    expect(await button("Not on the muscle map")).toBeInTheDocument();
  });

  // The guess there would say the user's own answer had been lost.
  it("says so once, in its own place, when it didn't load, and loads on a second try", async () => {
    let off = true;
    mockApi({ start: [{ exercise_name: "Pull Ups", main: ["biceps"], also: [] }], down: () => off });
    show();
    const failed = await screen.findByRole("button", { name: "Couldn't load what this works. Retry" }, { timeout: 4000 });
    expect(toast.error).not.toHaveBeenCalled();
    off = false;
    await userEvent.click(failed);
    expect(await button("Works biceps.")).toBeInTheDocument();
  });
});

describe("putting it right", () => {
  it("goes round nothing, works and helps", async () => {
    mockApi();
    show();
    await userEvent.click(await button(/^Works lats/));
    expect(on()).toEqual(["Biceps, helps", "Upper back, helps", "Lats, works"]);
    await userEvent.click(await button("Chest"));
    expect(on()).toContain("Chest, works");
    await userEvent.click(await button("Chest, works"));
    expect(on()).toContain("Chest, helps");
    await userEvent.click(await button("Chest, helps"));
    expect(on()).toEqual(["Biceps, helps", "Upper back, helps", "Lats, works"]);
  });

  it("takes the focus, as the line that had it is gone", async () => {
    mockApi();
    show();
    await userEvent.click(await button(/^Works lats/));
    expect(await button("Chest")).toHaveFocus();
  });

  it("saves the answer, says it, and hands focus back to the line", async () => {
    const sent = mockApi();
    show();
    await userEvent.click(await button(/^Works lats/));
    await userEvent.click(await button("Biceps, helps"));
    await userEvent.click(await button("Forearms"));
    await userEvent.click(await button("Save"));
    const line = await button("Works lats and forearms. Upper back helps.");
    expect(sent).toEqual([{ exercise_name: "Pull Ups", works: { main: ["lats", "forearms"], also: ["upper-back"] } }]);
    expect(line).toHaveFocus();
  });

  it("keeps no answer that is only the guess again, so a better guess can still reach it", async () => {
    const sent = mockApi({ start: [{ exercise_name: "Pull Ups", main: ["lats"], also: ["upper-back"] }] });
    show();
    await userEvent.click(await button("Works lats. Upper back helps."));
    await userEvent.click(await button("Biceps"));
    await userEvent.click(await button("Biceps, works"));
    await userEvent.click(await button("Save"));
    await button("Works lats. Biceps and upper back help.");
    expect(sent).toEqual([{ exercise_name: "Pull Ups", works: null }]);
  });

  it("goes back to the guess, once there is an answer to go back from", async () => {
    const sent = mockApi();
    show();
    await userEvent.click(await button(/^Works lats/));
    expect(screen.queryByRole("button", { name: "Use the app's guess" })).toBeNull();
    await userEvent.click(await button("Lats, works"));
    await userEvent.click(await button("Save"));
    await userEvent.click(await button("Biceps, upper back and lats help."));
    await userEvent.click(await button("Use the app's guess"));
    expect(await button("Works lats. Biceps and upper back help.")).toBeInTheDocument();
    expect(sent.map((s) => s.works)).toEqual([{ main: [], also: ["biceps", "upper-back", "lats"] }, null]);
  });

  it("takes a lift off the map when nothing is left", async () => {
    const sent = mockApi({ start: [{ exercise_name: "Shrugs", main: ["upper-back"], also: [] }] });
    show("Shrugs");
    await userEvent.click(await button("Works upper back."));
    await userEvent.click(await button("Upper back, works"));
    await userEvent.click(await button("Upper back, helps"));
    await userEvent.click(await button("Save"));
    expect(await button("Not on the muscle map")).toBeInTheDocument();
    expect(sent).toEqual([{ exercise_name: "Shrugs", works: { main: [], also: [] } }]);
  });

  it("leaves it as it was on Cancel", async () => {
    const sent = mockApi();
    show();
    await userEvent.click(await button(/^Works lats/));
    await userEvent.click(await button("Chest"));
    await userEvent.click(await button("Cancel"));
    expect(await button("Works lats. Biceps and upper back help.")).toHaveFocus();
    expect(sent).toEqual([]);
  });

  it("can't be cancelled once it is saving, as that would stop nothing", async () => {
    mockApi({ slow: true });
    show();
    await userEvent.click(await button(/^Works lats/));
    await userEvent.click(await button("Chest"));
    expect(await button("Cancel")).toBeEnabled();
    await userEvent.click(await button("Save"));
    expect(await button("Cancel")).toBeDisabled();
  });

  // The server refuses an answer naming a muscle it doesn't have.
  it("leaves out a muscle this version doesn't have, as a restored file could name one", async () => {
    const sent = mockApi({ start: [{ exercise_name: "Pull Ups", main: ["lats", "serratus" as never], also: ["wing" as never] }] });
    show();
    await userEvent.click(await button("Works lats."));
    await userEvent.click(await button("Chest"));
    await userEvent.click(await button("Save"));
    await button("Works lats and chest.");
    expect(sent).toEqual([{ exercise_name: "Pull Ups", works: { main: ["lats", "chest"], also: [] } }]);
  });

  it("stays open with the choice when it doesn't save", async () => {
    mockApi({ refuse: true });
    show();
    await userEvent.click(await button(/^Works lats/));
    await userEvent.click(await button("Chest"));
    await userEvent.click(await button("Save"));
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    expect(on()).toContain("Chest, works");
  });
});
