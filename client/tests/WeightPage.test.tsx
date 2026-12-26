import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider, onlineManager } from "@tanstack/react-query";
import { toast } from "sonner";
import { shiftISO, type BodyWeightEntry, type Goal, type LiftProgress, type LiftStatus } from "@dashboard/shared";
import { WeightPage } from "../src/features/weight/WeightPage";
import { createQueryClient } from "../src/lib/queryClient";
import * as apiModule from "../src/lib/api";
import { ApiError } from "../src/lib/api";
import { listDate } from "../src/lib/dates";

// Callable too: a delete offers Undo through toast() itself.
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));
vi.mock("@/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }),
}));

const TODAY = "2026-10-14"; // a Wednesday
const entry = (date: string, weight_kg: number): BodyWeightEntry => ({
  id: `w-${date}`, user_id: "u1", date, weight_kg, notes: null, created_at: `${date}T08:00:00Z`,
});
/** 20 daily weigh-ins ending today, newest first as the API sends them, falling 0.5 kg a week to 80. */
const HISTORY = Array.from({ length: 20 }, (_, i) => entry(shiftISO(TODAY, -i), Math.round((80 + (0.5 * i) / 7) * 10) / 10));
const GOAL: Goal = { id: "g", user_id: "u1", kind: "weight", exercise_name: null, target_kg: 78, start_kg: 84, created_at: "" };

interface Routes {
  weights?: BodyWeightEntry[] | Error;
  goals?: Goal[] | Error | Promise<Goal[]>;
  saveFails?: boolean;
  /** Gym's lift statuses, for the composition line. */
  progress?: LiftProgress[] | Error | Promise<LiftProgress[]>;
}

const lift = (name: string, status: LiftStatus): LiftProgress => ({
  name, status, best: null, change: null, weeksSinceBest: null, lastDate: TODAY, days: [],
});

/** By path, never by call order (CLAUDE.md). */
function mockApi(routes: Routes = {}) {
  const state = { weights: routes.weights ?? HISTORY };
  const calls: { method: string; path: string; body?: unknown }[] = [];
  vi.spyOn(apiModule, "api").mockImplementation(async (path: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, path, body });
    if (path.startsWith("/api/workouts/progress")) {
      const progress = routes.progress ?? [];
      if (progress instanceof Error) throw progress;
      return (await progress) as never;
    }
    if (method === "POST" && path === "/api/weight") {
      if (routes.saveFails) throw new ApiError(500, "boom");
      return entry(body.date, body.weight_kg) as never;
    }
    if (method === "DELETE" && path.startsWith("/api/weight/")) return undefined as never;
    if (path.startsWith("/api/weight")) {
      if (state.weights instanceof Error) throw state.weights;
      return state.weights as never;
    }
    if (path.startsWith("/api/goals")) {
      const goals = routes.goals ?? [GOAL];
      if (goals instanceof Error) throw goals;
      return (await goals) as never;
    }
    throw new Error(`unmocked path: ${method} ${path}`);
  });
  return { state, calls };
}

function renderPage(opts: { seed?: BodyWeightEntry[]; offline?: boolean; lifts?: { date: string; data: LiftProgress[] }; sent?: BodyWeightEntry } = {}) {
  const qc = createQueryClient();
  const def = qc.getDefaultOptions();
  qc.setDefaultOptions({ ...def, queries: { ...def.queries, retry: false } });
  if (opts.seed) qc.setQueryData(["weight", "u1"], opts.seed);
  if (opts.lifts) qc.setQueryData(["liftProgress", "u1", opts.lifts.date], opts.lifts.data);
  if (opts.offline) onlineManager.setOnline(false);
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[{ pathname: "/weight", state: opts.sent ? { weighIn: opts.sent } : null }]}>
        <WeightPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return qc;
}

beforeEach(() => {
  // Local noon, so the local calendar day is TODAY whatever the runner's timezone.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 9, 14, 12));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  onlineManager.setOnline(true);
});

describe("Weight page", () => {
  it("opens on the 7-day average, the rate and the goal", async () => {
    mockApi();
    renderPage();
    expect(await screen.findByText("7-day average")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Weight" })).toBeInTheDocument();
    expect(screen.getByText(/kg a week/)).toBeInTheDocument();
    expect(screen.getByText("Goal 78 kg")).toBeInTheDocument();
  });

  it("waits for the goals before drawing a conclusion", async () => {
    let release!: (goals: Goal[]) => void;
    mockApi({ goals: new Promise<Goal[]>((r) => (release = r)) });
    const qc = renderPage();
    await waitFor(() => expect(qc.getQueryData(["weight", "u1"])).toBeDefined());
    expect(screen.getByRole("status", { name: "Loading your weight history" })).toBeInTheDocument();
    expect(screen.queryByText("7-day average")).toBeNull();
    await act(async () => release([GOAL]));
    expect(await screen.findByText("7-day average")).toBeInTheDocument();
  });

  it("says when the goal could not be loaded", async () => {
    mockApi({ goals: new ApiError(500, "boom") });
    renderPage();
    expect(await screen.findByText("Couldn't load your goal")).toBeInTheDocument();
  });

  // Offline, with weigh-ins saved and goals never loaded.
  it("draws without the goal while offline with none saved, rather than spinning", async () => {
    mockApi();
    renderPage({ seed: HISTORY, offline: true });
    expect(await screen.findByText("Couldn't load your goal")).toBeInTheDocument();
    expect(screen.getByText("7-day average")).toBeInTheDocument();
  });

  // Once drawn without the goals, the signal returning refetches them; spinning would unmount an open sheet.
  it("stays drawn, with an open sheet, when the signal returns and the goals start loading", async () => {
    let release!: (goals: Goal[]) => void;
    mockApi({ goals: new Promise<Goal[]>((r) => (release = r)) });
    const qc = renderPage({ seed: HISTORY, offline: true });
    expect(await screen.findByText("Couldn't load your goal")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Log" }));
    const field = screen.getByLabelText("Weight (kg)");
    await userEvent.clear(field);
    await userEvent.type(field, "79.6");

    await act(async () => onlineManager.setOnline(true));
    await waitFor(() => expect(qc.getQueryState(["goals", "u1"])?.fetchStatus).toBe("fetching"));
    await act(async () => {}); // let the page re-render on that state
    expect(screen.queryByRole("status", { name: "Loading your weight history" })).toBeNull();
    expect(screen.getByLabelText("Weight (kg)")).toHaveValue("79.6");

    await act(async () => release([GOAL]));
    expect(await screen.findByText("Goal 78 kg")).toBeInTheDocument();
  });

  it("lists weeks for 3M and months for 6M", async () => {
    mockApi();
    renderPage();
    expect(await screen.findByText("Weeks")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "3M" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /^This week/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "6M" }));
    expect(screen.getByText("Months")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^This month/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "6M" })).toHaveAttribute("aria-pressed", "true");
  });

  it("opens a week onto its weigh-ins, and a weigh-in onto the sheet", async () => {
    const { calls } = mockApi();
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: /^This week/ }));
    await userEvent.click(screen.getByText("80.0 kg"));
    expect(screen.getByRole("dialog", { name: /^Edit / })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(calls.some((c) => c.method === "DELETE" && c.path === "/api/weight/w-2026-10-14")).toBe(true));
  });

  it("opens the weigh-in the map diary sent", async () => {
    mockApi();
    renderPage({ sent: { id: "w-x", user_id: "u1", date: "2026-10-02", weight_kg: 81.2, notes: null, created_at: "" } });
    expect(await screen.findByRole("dialog", { name: `Edit ${listDate("2026-10-02", TODAY)}` })).toBeInTheDocument();
  });

  it("closes an open week when the range changes", async () => {
    mockApi();
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: /^This week/ }));
    expect(screen.getByText("80.0 kg")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "1M" }));
    expect(screen.queryByText("80.0 kg")).toBeNull();
  });

  it("logs from the Log button against today", async () => {
    const { calls } = mockApi();
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Log" }));
    expect(screen.getByRole("dialog", { name: "Log weight" })).toBeInTheDocument();
    const field = screen.getByLabelText("Weight (kg)");
    await userEvent.clear(field);
    await userEvent.type(field, "79.6");
    await userEvent.click(screen.getByRole("button", { name: "Update" }));
    await waitFor(() =>
      expect(calls.find((c) => c.method === "POST")?.body).toEqual({ date: TODAY, weight_kg: 79.6, notes: null }),
    );
  });

  // Log closes the sheet but its exit animation keeps it mounted: wait for it to close before reopening.
  it("gives a failed weigh-in back when Log is opened again", async () => {
    mockApi({ saveFails: true });
    const qc = renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Log" }));
    const field = screen.getByLabelText("Weight (kg)");
    await userEvent.clear(field);
    await userEvent.type(field, "79.6");
    await userEvent.type(screen.getByLabelText("Notes"), "after a run");
    await userEvent.click(screen.getByRole("button", { name: "Update" }));
    await waitFor(() => expect(qc.getMutationCache().getAll()[0]?.state.status).toBe("error"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await userEvent.click(screen.getByRole("button", { name: "Log" }));
    expect(screen.getByLabelText("Weight (kg)")).toHaveValue("79.6");
    expect(screen.getByLabelText("Notes")).toHaveValue("after a run");
  });

  it("says so, with no range and no average to be missing, when there are no weigh-ins", async () => {
    mockApi({ weights: [] });
    renderPage();
    expect(await screen.findByText("No weigh-ins yet")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "3M" })).toBeNull();
    expect(screen.queryByText("7-day average")).toBeNull();
    expect(screen.queryByText("—")).toBeNull();
  });
});

// The composition line, from the rate and Gym's lift statuses.
describe("Weight page, the composition line", () => {
  const SIX_UP_ONE_BACK = [...["A", "B", "C", "D", "E", "F"].map((n) => lift(n, "moving")), lift("G", "back")];

  it("says what the weight is made of, from the rate and Gym's lifts", async () => {
    const { calls } = mockApi({ progress: SIX_UP_ONE_BACK });
    renderPage();
    const verdict = await screen.findByText("Losing fat, keeping strength");
    expect(verdict).toHaveClass("text-good");
    expect(verdict.closest("p")).toHaveTextContent("6 lifts climbing, 1 slipping");
    expect(calls.find((c) => c.path.startsWith("/api/workouts/progress"))?.path).toContain("today=2026-10-14");
  });

  it("draws the page while the lifts load, without the line", async () => {
    mockApi({ progress: new Promise<LiftProgress[]>(() => {}) });
    renderPage();
    expect(await screen.findByText("7-day average")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Log" })).toBeInTheDocument();
    expect(screen.queryByText(/lifts? (climbing|holding|slipping)/)).toBeNull();
  });

  // R4: offline on a new day, yesterday's statuses stand in, as on Stats.
  it("reads yesterday's lift statuses offline on a new day", async () => {
    mockApi();
    renderPage({ seed: HISTORY, offline: true, lifts: { date: shiftISO(TODAY, -1), data: SIX_UP_ONE_BACK } });
    const verdict = await screen.findByText("Losing fat, keeping strength");
    expect(verdict.closest("p")).toHaveTextContent("6 lifts climbing, 1 slipping");
  });

  it("hides the line, and says nothing, when the lifts fail", async () => {
    vi.mocked(toast.error).mockClear();
    mockApi({ progress: new ApiError(500, "boom") });
    const qc = renderPage();
    expect(await screen.findByText("7-day average")).toBeInTheDocument();
    await waitFor(() => expect(qc.getQueryState(["liftProgress", "u1", TODAY])?.status).toBe("error"));
    expect(screen.queryByText(/lifts? (climbing|holding|slipping)/)).toBeNull();
    expect(screen.queryByText(/Couldn't|Could not/)).toBeNull();
    expect(toast.error).not.toHaveBeenCalled();
  });
});

// Deferred from #31: the same defect as Home's, on the Weight page.
describe("Weight page, when loading fails", () => {
  it("keeps your history when a refresh fails", async () => {
    const { state } = mockApi();
    const qc = renderPage();
    expect(await screen.findByText("7-day average")).toBeInTheDocument();

    state.weights = new ApiError(500, "boom");
    await act(() => qc.refetchQueries({ queryKey: ["weight"] }));
    await waitFor(() => expect(qc.getQueryState(["weight", "u1"])?.status).toBe("error"));

    expect(screen.queryByText(/Couldn't load your weight/)).toBeNull();
    expect(screen.getByText("7-day average")).toBeInTheDocument();
  });

  it("says so when there is nothing to show, and tries again", async () => {
    const { state } = mockApi({ weights: new ApiError(500, "boom") });
    renderPage();
    expect(await screen.findByText("Couldn't load your weight history")).toBeInTheDocument();
    // Retry asks again, and what comes back is drawn.
    state.weights = HISTORY;
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("7-day average")).toBeInTheDocument();
  });
});
