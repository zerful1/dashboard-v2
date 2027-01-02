import { describe, it, expect, vi, afterEach, onTestFinished } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import type { ExerciseMuscles, Worked } from "@dashboard/shared";
import { toast } from "sonner";
import { Sheet } from "../src/components/ui/Sheet";
import { WorksLine } from "../src/features/gym/muscles/WorksLine";
import { keepFocus } from "../src/lib/keepFocus";
import { createQueryClient } from "../src/lib/queryClient";
import * as apiModule from "../src/lib/api";
import { ApiError } from "../src/lib/api";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/auth/AuthProvider", () => ({ useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }) }));

type Sent = { exercise_name: string; works: Worked | null };

/** By path. What is saved is kept, so it shows in the refetch. A save waits for `slow`, if there is one. */
function mockApi({ start = [], down = () => false, refuse = false, slow }: { start?: ExerciseMuscles[]; down?: () => boolean | Promise<boolean>; refuse?: boolean; slow?: Promise<unknown> } = {}) {
  let kept = start;
  const sent: Sent[] = [];
  vi.spyOn(apiModule, "api").mockImplementation(async (path: string, init?: RequestInit) => {
    if (path === "/api/profile") return { map_body: null } as never;
    if (path !== "/api/exercises/muscles") throw new Error(`unmocked path: ${path}`);
    if (await down()) throw new ApiError(400, "down");
    if (init?.method !== "PUT") return kept as never;
    await slow;
    if (refuse) throw new ApiError(400, "No");
    const one = JSON.parse(String(init.body)) as Sent;
    sent.push(one);
    kept = [...kept.filter((k) => k.exercise_name !== one.exercise_name), ...(one.works ? [{ exercise_name: one.exercise_name, ...one.works }] : [])];
    return undefined as never;
  });
  return sent;
}

const show = (exercise = "Pull Ups", qc: QueryClient = createQueryClient()) => render(<QueryClientProvider client={qc}><WorksLine exercise={exercise} /></QueryClientProvider>);
/** A save that waits until it is told to go on. */
const held = () => {
  let go!: () => void;
  return { slow: new Promise<void>((r) => (go = r)), go: () => go() };
};
const button = (name: string | RegExp) => screen.findByRole("button", { name });
/** The words in the editor that are on, as they are read out. */
const on = () => within(screen.getByRole("region", { name: "What it works" })).getAllByRole("button")
  .filter((b) => ["true", "mixed"].includes(b.getAttribute("aria-pressed") ?? ""))
  .map((b) => b.getAttribute("aria-label"));

afterEach(() => {
  delete (Element.prototype as Partial<Element>).scrollIntoView;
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
    let off: boolean | Promise<boolean> = true;
    mockApi({ start: [{ exercise_name: "Pull Ups", main: ["biceps"], also: [] }], down: () => off });
    onTestFinished(keepFocus());
    render(<QueryClientProvider client={createQueryClient()}><button>Menu</button><div><WorksLine exercise="Pull Ups" /></div></QueryClientProvider>);
    const failed = await screen.findByRole("button", { name: "Couldn't load what this works. Retry" }, { timeout: 4000 });
    expect(toast.error).not.toHaveBeenCalled();
    const { slow, go } = held();
    off = slow.then(() => false);
    await userEvent.click(failed);
    await waitFor(() => expect(failed).not.toBeInTheDocument());
    go();
    const line = await button("Works biceps.");
    // The word pressed is gone, but not its place: Tab goes on from there, not from the menu.
    await userEvent.tab();
    expect(line).toHaveFocus();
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

  it("comes into sight as it opens, saves the answer, says it, and hands focus back to the line", async () => {
    const sent = mockApi();
    const seen: (string | null)[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      seen.push(this.getAttribute("aria-label") ?? this.textContent);
    };
    show();
    await userEvent.click(await button(/^Works lats/));
    // Its Save would be below the end of a short window.
    expect(seen).toEqual(["What it works"]);
    await userEvent.click(await button("Biceps, helps"));
    await userEvent.click(await button("Forearms"));
    await userEvent.click(await button("Save"));
    const line = await button("Works lats and forearms. Upper back helps.");
    expect(sent).toEqual([{ exercise_name: "Pull Ups", works: { main: ["lats", "forearms"], also: ["upper-back"] } }]);
    expect(line).toHaveFocus();
    expect(seen).toEqual(["What it works", "Works lats and forearms. Upper back helps."]);
  });

  // Handed back by an effect, it is called as the effect's clean-up, and the whole page goes with the editor.
  it("closes where a scroll gives back a promise, as newer Chrome's does", async () => {
    mockApi();
    Element.prototype.scrollIntoView = () => Promise.resolve() as never;
    show();
    await userEvent.click(await button(/^Works lats/));
    await userEvent.click(await button("Cancel"));
    expect(await button("Works lats. Biceps and upper back help.")).toHaveFocus();
  });

  it("has Save and Cancel together at the foot of a sheet, above whatever comes after the editor", async () => {
    mockApi();
    render(
      <QueryClientProvider client={createQueryClient()}>
        <Sheet open onClose={() => {}} title="Pull Ups">
          <WorksLine exercise="Pull Ups" />
        </Sheet>
      </QueryClientProvider>,
    );
    await userEvent.click(await button(/^Works lats/));
    const bar = (await button("Close")).parentElement!;
    expect(within(bar).getAllByRole("button").map((b) => b.textContent)).toEqual(["Cancel", "Save", ""]);
  });

  it("has Save beside Cancel, where it has no sheet to stand at the foot of", async () => {
    mockApi();
    show();
    await userEvent.click(await button(/^Works lats/));
    const row = (await button("Save")).parentElement!;
    expect((await button("Cancel")).parentElement).toBe(row);
    // The panel it is in there can be too short for the whole editor.
    expect(row).toHaveClass("sticky", "bottom-0");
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
    // It says so before it is pressed: "Save" there took a lift out of every list without a word.
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    await userEvent.click(await button("Leave off the map"));
    expect(await button("Not on the muscle map")).toBeInTheDocument();
    expect(sent).toEqual([{ exercise_name: "Shrugs", works: { main: [], also: [] } }]);
  });

  // A lift it can't read is opened to say what it works, and the white block there said to leave it off.
  it("has no white block before a muscle is chosen, and then Save is it", async () => {
    mockApi();
    show("Burpees");
    await userEvent.click(await button("Say what this works"));
    expect(await button("Leave off the map")).not.toHaveClass("block-action");
    await userEvent.click(await button("Quads"));
    expect(await button("Save")).toHaveClass("block-action");
  });

  it("lights a muscle with its word under a mouse, and the word with its muscle", async () => {
    mockApi();
    const { container } = show();
    await userEvent.click(await button(/^Works lats/));
    const [word, shape] = [await button("Chest"), container.querySelector('path[data-muscle="chest"]')!];
    const lit = () => [shape.classList.contains("stroke-text"), word.classList.contains("text-text")];
    for (const over of [word, shape]) {
      expect(lit()).toEqual([false, false]);
      fireEvent.pointerOver(over, { pointerType: "mouse" });
      expect(lit()).toEqual([true, true]);
      fireEvent.pointerOver(await button("Calves"), { pointerType: "mouse" });
    }
  });

  it("doesn't offer a guess where there is none to go back to", async () => {
    const sent = mockApi({ start: [{ exercise_name: "Burpees", main: ["quads"], also: [] }] });
    show("Burpees");
    await userEvent.click(await button("Works quads."));
    expect(screen.queryByRole("button", { name: "Use the app's guess" })).toBeNull();
    await userEvent.click(await button("Remove my answer"));
    expect(await button("Say what this works")).toBeInTheDocument();
    expect(sent).toEqual([{ exercise_name: "Burpees", works: null }]);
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
    mockApi({ slow: held().slow });
    show();
    await userEvent.click(await button(/^Works lats/));
    await userEvent.click(await button("Chest"));
    expect(await button("Cancel")).toBeEnabled();
    await userEvent.click(await button("Save"));
    expect(await button("Cancel")).toBeDisabled();
  });

  // Tapped then, a muscle would show as chosen and go with the editor, never sent.
  it("takes no more taps while it saves", async () => {
    mockApi({ slow: held().slow });
    show();
    await userEvent.click(await button(/^Works lats/));
    const words = () => screen.getByRole("button", { name: "Chest", hidden: true });
    expect(words().closest("[inert]")).toBeNull();
    await userEvent.click(await button("Save"));
    expect(words().closest("[inert]")).not.toBeNull();
    // Save itself is outside it: it says that it is busy.
    expect((await button("Save")).closest("[inert]")).toBeNull();
  });

  // A new answer there would start from the old one, and undo the one on its way.
  it("waits for a save still on its way when it is opened again, and then says that answer", async () => {
    const { slow, go } = held();
    mockApi({ slow });
    const qc = createQueryClient();
    const first = show("Pull Ups", qc);
    await userEvent.click(await button(/^Works lats/));
    await userEvent.click(await button("Chest"));
    await userEvent.click(await button("Save"));
    first.unmount();
    show("Pull Ups", qc);
    expect(await screen.findByText("Saving…")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
    // Only that lift's.
    show("Bench Press", qc);
    expect(await button(/^Works chest/)).toBeInTheDocument();
    go();
    expect(await button("Works lats and chest. Biceps and upper back help.")).toBeInTheDocument();
    expect(screen.queryByText("Saving…")).toBeNull();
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

  it("stays open with the choice when it doesn't save, and has the focus again", async () => {
    const { slow, go } = held();
    mockApi({ refuse: true, slow });
    show();
    await userEvent.click(await button(/^Works lats/));
    await userEvent.click(await button("Chest"));
    await userEvent.click(await button("Save"));
    // A browser takes the focus off a button that is disabled. jsdom doesn't, nor lets it be blurred.
    await waitFor(async () => expect(await button("Save")).toBeDisabled());
    act(() => {
      const other = document.body.appendChild(document.createElement("button"));
      other.focus();
      other.remove();
    });
    expect(document.body).toHaveFocus();
    go();
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    expect(on()).toContain("Chest, works");
    // Or Tab would start again from the top.
    await waitFor(async () => expect(await button("Save")).toHaveFocus());
  });
});
