import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { toLocalISO, type Goal, type Projection } from "@dashboard/shared";
import { GoalsSection } from "../src/features/insights/GoalsSection";
import * as apiModule from "../src/lib/api";
import { ApiError } from "../src/lib/api";

vi.mock("@/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }),
}));

const goal = (over: Partial<Goal>): Goal => ({
  id: "g1", user_id: "u1", kind: "weight", exercise_name: null, target_kg: 75, start_kg: 79, created_at: "", ...over,
});
const HISTORY = ["Lat Pulldown", "T Bar Row", "Seated Cable Row"];

/** By method and path, longest prefix first. Writes answer once `saved` does, and a delete shows in the next list. */
function mockApi(goals: Goal[], projections: Projection[], saved: Promise<void> = Promise.resolve()) {
  const calls: { key: string; body?: unknown }[] = [];
  vi.spyOn(apiModule, "api").mockImplementation(async (path: string, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${path}`;
    calls.push({ key, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (init?.method) await saved;
    if (init?.method === "DELETE") goals = goals.filter((g) => !path.endsWith(g.id));
    if (key.startsWith("GET /api/insights/projections")) return projections as never;
    if (key.startsWith("GET /api/goals")) return goals as never;
    if (key.startsWith("PUT /api/goals/weight")) return goal({}) as never;
    if (key.startsWith("POST /api/goals/lifts")) return goal({ id: "new", kind: "lift" }) as never;
    if (key.startsWith("DELETE /api/goals/")) return undefined as never;
    throw new Error(`unexpected ${key}`);
  });
  return calls;
}

function renderSection(url = "/insights") {
  render(
    <MemoryRouter initialEntries={[url]}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <GoalsSection today="2026-09-30" historyNames={HISTORY} />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

/** The forms live in the sheet now: open it first. */
async function openSheet() {
  await userEvent.click(await screen.findByRole("button", { name: /^(Change|Set goals)$/ }));
}

afterEach(() => vi.restoreAllMocks());

describe("GoalsSection", () => {
  it("shows each goal with its projection sentence", async () => {
    mockApi(
      [goal({}), goal({ id: "g2", kind: "lift", exercise_name: "Lat Pulldown", target_kg: 75, start_kg: 66 })],
      [
        { goalId: "g1", status: "projected", date: "2026-11-09", ratePerWeek: -0.4, current: 78 },
        { goalId: "g2", status: "not-enough-data", have: 4, need: 6 },
      ],
    );
    renderSection();
    expect(await screen.findByText("around 9 Nov")).toBeInTheDocument();
    expect(screen.getByText("−0.4 kg a week")).toHaveClass("text-good");
    expect(screen.getByText("Lat Pulldown").closest("div")!.parentElement).toHaveTextContent("target 75 kg");
    expect(screen.getByText("Not enough data yet (4 of 6 sessions)")).toBeInTheDocument();
  });

  it("draws how far each goal has come, in words too", async () => {
    mockApi(
      [
        goal({ target_kg: 70, start_kg: 80 }),
        goal({ id: "g2", kind: "lift", exercise_name: "Row", target_kg: 75, start_kg: 66 }),
        goal({ id: "g3", kind: "lift", exercise_name: "Squat", target_kg: 100, start_kg: 90 }),
      ],
      [
        { goalId: "g1", status: "projected", date: "2026-11-09", ratePerWeek: -0.4, current: 77.5 },
        { goalId: "g2", status: "reached", current: 75 },
        { goalId: "g3", status: "away", ratePerWeek: -0.5, current: 88 },
      ],
    );
    renderSection();
    expect(await screen.findByText("25% of the way from 80 kg to 70 kg")).toHaveClass("sr-only");
    expect(screen.getByText("100% of the way from 66 kg to 75 kg")).toBeInTheDocument();
    expect(screen.getByText("0% of the way from 90 kg to 100 kg")).toBeInTheDocument();
    const widths = [...document.querySelectorAll<HTMLElement>('[data-part="progress"]')].map((b) => b.style.width);
    expect(widths).toEqual(["25%", "100%", "0%"]);
  });

  it("draws no bar for a goal with no starting value", async () => {
    mockApi([goal({ start_kg: null })], [{ goalId: "g1", status: "flat", ratePerWeek: 0, current: 78 }]);
    renderSection();
    expect(await screen.findByText("Flat at this rate")).toBeInTheDocument();
    expect(document.querySelector('[data-part="progress"]')).toBeNull();
    expect(screen.queryByText(/of the way/)).toBeNull();
  });

  // The projections query opts out of the toast, so the section must show its failure itself.
  it("says when projections could not load, and retries", async () => {
    let fail = true;
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
      if (path.startsWith("/api/insights/projections")) {
        if (fail) throw new ApiError(500, "Server error");
        return [{ goalId: "g1", status: "reached", current: 75 }] as never;
      }
      if (path.startsWith("/api/goals")) return [goal({})] as never;
      throw new Error(`unexpected ${path}`);
    });
    renderSection();
    expect(await screen.findByText("Couldn't load projections")).toBeInTheDocument();
    // The goal is there, with nothing still on its way.
    expect(screen.getByText("Weight")).toBeInTheDocument();
    expect(screen.queryByText("…")).toBeNull();
    fail = false;
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Reached")).toBeInTheDocument();
    expect(screen.queryByText("Couldn't load projections")).toBeNull();
  });

  describe("with no signal", () => {
    afterEach(() => onlineManager.setOnline(true));

    function offline(saved?: Goal[]) {
      mockApi([], []);
      onlineManager.setOnline(false);
      const qc = new QueryClient();
      if (saved) qc.setQueryData(["goals", "u1"], saved);
      render(
        <MemoryRouter>
          <QueryClientProvider client={qc}>
            <GoalsSection today="2026-09-30" historyNames={HISTORY} />
          </QueryClientProvider>
        </MemoryRouter>,
      );
    }

    it("says the goals couldn't load when none are saved", () => {
      offline();
      expect(screen.getByText("Couldn't load goals")).toBeInTheDocument();
      expect(screen.queryByRole("status")).toBeNull();
    });

    it("shows the saved goals, and says their projections couldn't load", () => {
      offline([goal({})]);
      expect(screen.getByText("Weight")).toBeInTheDocument();
      expect(screen.getByText("Couldn't load projections")).toBeInTheDocument();
      expect(screen.queryByText("…")).toBeNull();
    });
  });

  it("saves a target weight", async () => {
    const calls = mockApi([], []);
    renderSection();
    await openSheet();
    await userEvent.type(await screen.findByLabelText("Target weight (kg)"), "74.5");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(calls).toContainEqual({ key: "PUT /api/goals/weight", body: { target_kg: 74.5, today: toLocalISO() } });
  });

  it("adds a lift goal in the history's spelling", async () => {
    const calls = mockApi([], []);
    renderSection();
    await openSheet();
    await userEvent.type(await screen.findByLabelText("Lift"), "lat pulldown");
    await userEvent.type(screen.getByLabelText("Target (kg)"), "75");
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(calls).toContainEqual({ key: "POST /api/goals/lifts", body: { exercise_name: "Lat Pulldown", target_kg: 75, today: toLocalISO() } });
  });

  it("says why a target can't be saved, before anything is sent", async () => {
    mockApi([], []);
    renderSection();
    await openSheet();
    const weight = await screen.findByLabelText("Target weight (kg)");
    await userEvent.type(weight, "745");
    expect(weight).toHaveAccessibleDescription("Up to 500 kg");
    expect(weight).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Lift"), "Squat");
    await userEvent.type(screen.getByLabelText("Target (kg)"), "1oo");
    expect(screen.getByLabelText("Target (kg)")).toHaveAccessibleDescription("Numbers only");
    expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();
  });

  // The form goes away at the limit.
  it("hides the add form at 5 lift goals", async () => {
    const lifts = ["A", "B", "C", "D", "E"].map((n, i) => goal({ id: `l${i}`, kind: "lift", exercise_name: n }));
    mockApi(lifts, []);
    renderSection();
    await openSheet();
    const sheet = within(await screen.findByRole("dialog", { name: "Goals" }));
    expect(sheet.getByRole("button", { name: "Remove E goal" }).parentElement).toHaveTextContent("E75 kg");
    expect(screen.queryByLabelText("Lift")).toBeNull();
    expect(screen.getByText("5 of 5 lift goals")).toBeInTheDocument();
  });

  // It answered "That lift already has a goal", and the way round was to remove it and type the name again.
  it("changes a lift's target in place, with every goal taken too", async () => {
    const lifts = ["A", "B", "C", "D", "Lat Pulldown"].map((n, i) => goal({ id: `l${i}`, kind: "lift", exercise_name: n }));
    const calls = mockApi(lifts, []);
    renderSection();
    await openSheet();
    await userEvent.click(await screen.findByRole("button", { name: "Change Lat Pulldown goal, 75 kg" }));
    const target = screen.getByLabelText("Target (kg)");
    expect(target).toHaveFocus();
    expect(target).toHaveValue("75");
    expect(screen.queryByText("5 of 5 lift goals")).toBeNull();
    await userEvent.clear(target);
    await userEvent.type(target, "80");
    await userEvent.click(within(screen.getByLabelText("Lift").closest("form")!).getByRole("button", { name: "Save" }));
    expect(calls.find((c) => c.key === "POST /api/goals/lifts")?.body).toMatchObject({ exercise_name: "Lat Pulldown", target_kg: 80 });
  });

  it("takes a goal's own lift typed in any case as a change, and nothing new past the fifth", async () => {
    const lifts = ["A", "B", "C", "D", "Squat"].map((n, i) => goal({ id: `l${i}`, kind: "lift", exercise_name: n }));
    const calls = mockApi(lifts, []);
    renderSection();
    await openSheet();
    await userEvent.click(await screen.findByRole("button", { name: "Change Squat goal, 75 kg" }));
    const lift = screen.getByLabelText("Lift");
    const form = within(lift.closest("form")!);
    await userEvent.type(lift, "s");
    expect(form.getByRole("button", { name: "Add" })).toBeDisabled();
    expect(screen.getByText("5 of 5 lift goals")).toBeInTheDocument();
    await userEvent.clear(lift);
    // Cleared, the form has nothing to do and goes.
    expect(screen.queryByLabelText("Lift")).toBeNull();
    expect(calls.filter((c) => c.key.startsWith("POST"))).toEqual([]);
  });

  it("removes a lift goal", async () => {
    const calls = mockApi([goal({ id: "g2", kind: "lift", exercise_name: "Lat Pulldown" })], []);
    renderSection();
    await openSheet();
    await userEvent.click(await screen.findByRole("button", { name: "Remove Lat Pulldown goal" }));
    expect(calls.map((c) => c.key)).toContain("DELETE /api/goals/g2");
  });

  it("saves the goal whose box Enter is pressed in, and not the other", async () => {
    const calls = mockApi([], []);
    const sent = () => calls.map((c) => c.key).filter((k) => !k.startsWith("GET"));
    renderSection();
    await openSheet();
    await userEvent.type(screen.getByLabelText("Lift"), "Squat");
    await userEvent.type(screen.getByLabelText("Target weight (kg)"), "74.5{Enter}");
    await waitFor(() => expect(sent()).toEqual(["PUT /api/goals/weight"]));
    await userEvent.type(screen.getByLabelText("Target (kg)"), "120{Enter}");
    await waitFor(() => expect(sent()).toEqual(["PUT /api/goals/weight", "POST /api/goals/lifts"]));
  });

  // The second tap was once refused, and the boxes stayed filled as if nothing had saved.
  it("adds a goal once for a double tap, then empties the boxes", async () => {
    let answer!: () => void;
    const calls = mockApi([], [], new Promise((done) => (answer = done)));
    renderSection();
    await openSheet();
    await userEvent.type(await screen.findByLabelText("Lift"), "Squat");
    await userEvent.type(screen.getByLabelText("Target (kg)"), "120");
    await userEvent.dblClick(screen.getByRole("button", { name: "Add" }));
    expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();
    answer();
    await waitFor(() => expect(screen.getByLabelText("Lift")).toHaveValue(""));
    expect(screen.getByLabelText("Target (kg)")).toHaveValue("");
    expect(calls.filter((c) => c.key === "POST /api/goals/lifts")).toHaveLength(1);
  });

  it("removes one goal for a double tap, not the one that moves up into its place", async () => {
    const lifts = ["Lat Pulldown", "Squat"].map((n, i) => goal({ id: `l${i}`, kind: "lift", exercise_name: n }));
    const calls = mockApi(lifts, []);
    renderSection();
    await openSheet();
    const first = await screen.findByRole("button", { name: "Remove Lat Pulldown goal" });
    // Held still, or a busy machine takes longer over it than a finger does.
    let now = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    await userEvent.click(first);
    now += 150;
    await waitFor(() => expect(screen.queryByRole("button", { name: "Remove Lat Pulldown goal" })).toBeNull());
    await userEvent.click(screen.getByRole("button", { name: "Remove Squat goal" }));
    expect(calls.map((c) => c.key).filter((k) => k.startsWith("DELETE"))).toEqual(["DELETE /api/goals/l0"]);
  });

  it("keeps the forms in a sheet, behind Change", async () => {
    mockApi([goal({})], []);
    renderSection();
    expect((await screen.findByText("Weight")).closest("div")!.parentElement).toHaveTextContent("target 75 kg");
    expect(screen.queryByLabelText("Target weight (kg)")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Change" }));
    expect(screen.getByRole("dialog", { name: "Goals" })).toBeInTheDocument();
    expect(screen.getByLabelText("Target weight (kg)")).toBeInTheDocument();
  });

  // "Target now", not "Now": above "Target weight", a bare "Now 75 kg" read as your weight today.
  it("says the current target above the weight field, not only as a placeholder", async () => {
    mockApi([goal({})], []);
    renderSection();
    await openSheet();
    const now = screen.getByText("Target now 75 kg");
    expect(now.compareDocumentPosition(screen.getByLabelText("Target weight (kg)")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("says no current target when there is none", async () => {
    mockApi([], []);
    renderSection();
    await openSheet();
    expect(screen.getByLabelText("Target weight (kg)")).toBeInTheDocument();
    expect(screen.queryByText(/^Target now /)).toBeNull();
  });

  it("gives Change a tap area of at least 44 px", async () => {
    mockApi([goal({})], []);
    renderSection();
    expect(await screen.findByRole("button", { name: "Change" })).toHaveClass("min-h-11", "min-w-11");
  });

  // Settings' shortcut.
  it("opens the goals sheet from ?open=goals", async () => {
    mockApi([goal({})], []);
    renderSection("/insights?open=goals");
    expect(await screen.findByRole("dialog", { name: "Goals" })).toBeInTheDocument();
  });

  it("says there are no goals yet, and offers to set them", async () => {
    mockApi([], []);
    renderSection();
    expect(await screen.findByText("No goals yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Set goals" })).toBeInTheDocument();
  });

  it("stays open after a save, and closes on Close", async () => {
    const calls = mockApi([], []);
    renderSection();
    await openSheet();
    await userEvent.type(screen.getByLabelText("Target weight (kg)"), "74.5");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(calls).toContainEqual({ key: "PUT /api/goals/weight", body: { target_kg: 74.5, today: toLocalISO() } });
    // Wait for the save to finish (it clears the field), or a closing sheet is still open.
    await waitFor(() => expect(screen.getByLabelText("Target weight (kg)")).toHaveValue(""));
    expect(screen.getByRole("dialog", { name: "Goals" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Goals" })).toBeNull());
  });
});
