import { describe, it, expect, vi, afterEach, onTestFinished } from "vitest";
import { render, screen, waitFor, act, cleanup, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { HomePage } from "../src/pages/HomePage";
import { AuthProvider } from "../src/auth/AuthProvider";
import { createQueryClient } from "../src/lib/queryClient";
import * as apiModule from "../src/lib/api";
import { ApiError } from "../src/lib/api";
import { DEFAULT_SPLIT } from "@dashboard/shared";
import type { WorkoutSession } from "@dashboard/shared";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

// DEFAULT_SPLIT.week is [3,2,1,'rest',5,4,'rest'] Monday-first (1=Legs 2=Pull 3=Push 4=Lower 5=Upper).
const WED = "2026-08-26";
const THU = "2026-08-27";

/** Local noon, so the local calendar day is unambiguous in any timezone. */
function freeze(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(y!, m! - 1, d!, 12));
}

const session = (date: string, dayType: number, dayName: string, id = `s-${date}`): WorkoutSession => ({
  id, user_id: "1", date, day_type: dayType, day_name: dayName, notes: null, created_at: "",
});
const weighIn = (date: string, kg = 80.6) => ({ id: `w-${date}`, user_id: "1", date, weight_kg: kg, notes: null, created_at: "" });
const exercise = (name: string) => ({ id: name, user_id: "1", day_type: 1, exercise_name: name, sort_order: 1 });
const set = (name: string) => ({
  id: `${name}-${Math.random()}`, user_id: "1", session_id: "s1", exercise_name: name, set_number: 1,
  weight_kg: 100, reps: 5, reps_left: null, reps_right: null, is_bodyweight: false,
});
const TARGET = {
  id: "t1", user_id: "1", effective_from: "2026-01-01", goal_mode: "cut", calories: 2300,
  protein_g: 170, fat_g: 70, carbs_g: 230, created_at: "",
};

function client(): QueryClient {
  const qc = createQueryClient();
  const def = qc.getDefaultOptions();
  qc.setDefaultOptions({ ...def, queries: { ...def.queries, retry: false } });
  return qc;
}

function renderPage() {
  return render(
    <MemoryRouter>
      <QueryClientProvider client={client()}>
        <AuthProvider>
          <HomePage />
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

interface Overrides {
  splitNeverResolves?: boolean;
  splitFails?: boolean;
  sessions?: WorkoutSession[] | Error;
  weights?: unknown[] | Error;
  exercises?: unknown[];
  sets?: unknown[];
  targets?: unknown[];
  habits?: unknown[];
  cardio?: unknown[];
  /** Answers POST /api/weight in its place, e.g. a failure the test releases. */
  weighInResult?: () => Promise<unknown>;
}

/** Mocks by METHOD and PATH, never call order, longest prefix first. */
function mockApi(o: Overrides = {}) {
  const calls: { key: string; body?: unknown }[] = [];
  // Stateful, so the refetch after a weigh-in sees it, not yesterday.
  const state = { weights: o.weights };
  const routes: [string, (body?: { date: string; weight_kg: number }) => unknown][] = [
    ["GET /api/auth/me", () => ({ id: "1", email: "you@example.com" })],
    ["GET /api/profile", () => ({ user_id: "1", timezone: "Europe/London" })],
    ["GET /api/split", () => {
      if (o.splitFails) throw new ApiError(500, "boom");
      return o.splitNeverResolves ? new Promise(() => {}) : DEFAULT_SPLIT;
    }],
    ["GET /api/workouts/sessions", () => { if (o.sessions instanceof Error) throw o.sessions; return o.sessions ?? []; }],
    ["GET /api/workouts/session?", () => ({ ...session(WED, 1, "Legs", "s1"), sets: o.sets ?? [], cardio: o.cardio ?? [] })],
    ["GET /api/exercises", () => o.exercises ?? [exercise("Squat"), exercise("Lunge")]],
    ["POST /api/weight", (body) => {
      if (o.weighInResult) return o.weighInResult();
      const e = weighIn(body!.date, body!.weight_kg);
      state.weights = [e, ...(Array.isArray(state.weights) ? state.weights : [])];
      return e;
    }],
    ["GET /api/weight", () => { if (state.weights instanceof Error) throw state.weights; return state.weights ?? []; }],
    ["GET /api/nutrition/recents", () => []],
    ["GET /api/nutrition/diary", () => []],
    ["GET /api/nutrition/targets", () => o.targets ?? [TARGET]],
    ["GET /api/goals", () => []],
    ["GET /api/habits", () => o.habits ?? []],
  ];
  vi.spyOn(apiModule, "api").mockImplementation(async (path: string, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${path}`;
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ key, body });
    const hit = routes.find(([p]) => key.startsWith(p));
    if (!hit) throw new Error(`unexpected ${key}`);
    return hit[1](body) as never;
  });
  return calls;
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("HomePage, today at a glance", () => {
  // While auth resolves every query is disabled and reports isLoading false.
  it("shows no top slot and no day until everything has arrived", async () => {
    freeze(WED);
    mockApi({ weights: [weighIn(WED)] });
    renderPage();
    expect(screen.getByLabelText(/loading your day/i)).toBeInTheDocument();
    expect(screen.queryByText("Legs")).toBeNull();
    expect(await screen.findByRole("link", { name: /start workout/i })).toBeInTheDocument();
  });

  it("waits for the SPLIT before naming a day", async () => {
    // useSplit returns DEFAULT_SPLIT until it loads.
    freeze(WED);
    const calls = mockApi({ weights: [weighIn(WED)], splitNeverResolves: true });
    renderPage();
    // Let every other source be asked and answered first; until Home's own queries start.
    await waitFor(() =>
      expect(
        ["GET /api/workouts/sessions", "GET /api/weight", "GET /api/nutrition/diary", "GET /api/nutrition/targets", "GET /api/goals"]
          .every((p) => calls.some((c) => c.key.startsWith(p))),
      ).toBe(true),
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(screen.getByLabelText(/loading your day/i)).toBeInTheDocument();
    expect(screen.queryByText("Legs")).toBeNull();
  });

  it("puts the weigh-in on top until today has one", async () => {
    freeze(WED);
    mockApi({ weights: [weighIn("2026-08-25", 81)] });
    const { container } = renderPage();
    expect(await screen.findByLabelText("Today's weight (kg)")).toBeInTheDocument();
    expect(container.querySelector("[data-top]")).toHaveAttribute("data-top", "weigh-in");
    expect(screen.getByText(/81\.0 kg yesterday/)).toBeInTheDocument();
    // The workout waits below as a plain link, not the white action.
    expect(screen.getByRole("link", { name: /start workout/i })).toBeInTheDocument();
  });

  // The hand-over happens without a refresh.
  it("logs a weight from Home against today, and hands the top slot to the workout", async () => {
    freeze(WED);
    const calls = mockApi({ weights: [weighIn("2026-08-25", 81)] });
    renderPage();
    await userEvent.type(await screen.findByLabelText("Today's weight (kg)"), "80.6");
    await userEvent.click(screen.getByRole("button", { name: "Log" }));
    expect(calls.find((c) => c.key === "POST /api/weight")?.body).toEqual({ date: WED, weight_kg: 80.6 });
    expect(await screen.findByRole("link", { name: /start workout/i })).toBeInTheDocument();
    // Beside the day's first stop: the weight itself is now below the habits, where a slip in typing it went unseen.
    expect(screen.getByRole("link", { name: "80.6\u00a0kg" })).toHaveAttribute("href", "/weight");
  });

  // The day moves up as it is pressed, so the second half of a double tap opened Add food.
  it("does one thing for a double tap on Log", async () => {
    freeze(WED);
    mockApi({ weights: [weighIn("2026-08-25", 81)] });
    renderPage();
    await userEvent.type(await screen.findByLabelText("Today's weight (kg)"), "80.6");
    const at = { clientX: 300, clientY: 500, detail: 1 };
    fireEvent.pointerDown(screen.getByRole("button", { name: "Log" }), at);
    fireEvent.click(screen.getByRole("button", { name: "Log" }), at);
    await screen.findByRole("link", { name: /start workout/i });
    // Looked up at each press: Home draws the link again as the day moves up.
    const next = () => screen.getByRole("link", { name: /start workout/i });
    const pressed = vi.fn();
    document.addEventListener("click", pressed);
    onTestFinished(() => document.removeEventListener("click", pressed));
    fireEvent.click(next(), { ...at, detail: 2 });
    expect(pressed).not.toHaveBeenCalled();
    // Anywhere else, a press is heard at once.
    fireEvent.click(next(), { ...at, clientX: 60 });
    expect(pressed).toHaveBeenCalledTimes(1);
  });

  it("logs a weight typed with a comma, and refuses one with letters in it", async () => {
    freeze(WED);
    const calls = mockApi({ weights: [weighIn("2026-08-25")] });
    renderPage();
    const field = await screen.findByLabelText("Today's weight (kg)");
    await userEvent.type(field, "80.4kg");
    expect(screen.getByRole("button", { name: "Log" })).toBeDisabled();
    await userEvent.clear(field);
    await userEvent.type(field, "80,4");
    await userEvent.click(screen.getByRole("button", { name: "Log" }));
    await waitFor(() => expect(calls.find((c) => c.key === "POST /api/weight")?.body).toEqual({ date: WED, weight_kg: 80.4 }));
  });

  it("links the food figure to the Food page, on top or below, with Add food outside the link", async () => {
    freeze(WED);
    mockApi({ weights: [weighIn("2026-08-25")] });
    const first = renderPage();
    const compact = await screen.findByRole("link", { name: /^Food/ });
    expect(first.container.querySelector("[data-top]")).toHaveAttribute("data-top", "weigh-in");
    expect(compact).toHaveAttribute("href", "/nutrition");
    expect(compact).toHaveTextContent("2,300kcal left");
    expect(compact.querySelector("[data-glide=kcal]")).toHaveClass("text-[74px]");
    expect(compact.querySelector("button")).toBeNull();
    cleanup();
    vi.restoreAllMocks();
    mockApi({ weights: [weighIn(WED)], sets: [set("Squat"), set("Lunge")] });
    const second = renderPage();
    const prominent = await screen.findByRole("link", { name: /^Food/ });
    expect(second.container.querySelector("[data-top]")).toHaveAttribute("data-top", "food");
    expect(prominent.querySelector("[data-glide=kcal]")).toHaveClass("text-[min(172px,44vw)]");
    expect(prominent).toHaveAttribute("href", "/nutrition");
    expect(prominent.querySelector("button")).toBeNull();
  });

  // The failure is held until the field has unmounted, or an instant rollback passes with no fix.
  it("gives a failed weigh-in its typed value back", async () => {
    freeze(WED);
    let fail!: () => void;
    mockApi({
      weights: [weighIn("2026-08-25", 81)],
      weighInResult: () => new Promise((_, reject) => (fail = () => reject(new ApiError(500, "boom")))),
    });
    renderPage();
    await userEvent.type(await screen.findByLabelText("Today's weight (kg)"), "80.4");
    await userEvent.click(screen.getByRole("button", { name: "Log" }));
    expect(await screen.findByRole("link", { name: /start workout/i })).toBeInTheDocument();
    expect(screen.queryByLabelText("Today's weight (kg)")).toBeNull();
    await act(async () => fail());
    await waitFor(() => expect(screen.getByLabelText("Today's weight (kg)")).toHaveValue("80.4"));
  });

  // The habits card once mounted after the spinner.
  it("starts today's habits with the rest of the day, not after it", async () => {
    freeze(WED);
    const calls = mockApi({ weights: [weighIn(WED)], splitNeverResolves: true });
    renderPage();
    await waitFor(() => expect(calls.some((c) => c.key === "GET /api/split")).toBe(true));
    expect(screen.getByLabelText(/loading your day/i)).toBeInTheDocument();
    await waitFor(() => expect(calls.map((c) => c.key)).toContain(`GET /api/habits?today=${WED}`));
  });

  it("puts the workout on top once weighed in, with its progress", async () => {
    freeze(WED);
    mockApi({ weights: [weighIn(WED)], sets: [set("Squat"), set("Squat")] });
    const { container } = renderPage();
    expect(await screen.findByRole("link", { name: /continue workout/i })).toHaveAttribute("href", "/gym");
    expect(container.querySelector("[data-top]")).toHaveAttribute("data-top", "workout");
    expect(screen.getByText("1 of 2 exercises, 2 sets")).toBeInTheDocument();
  });

  it("puts food on top once every exercise has a set, and shows the workout done", async () => {
    freeze(WED);
    mockApi({ weights: [weighIn(WED)], sets: [set("Squat"), set("Lunge")] });
    const { container } = renderPage();
    expect(await screen.findByText("Done")).toBeInTheDocument();
    expect(container.querySelector("[data-top]")).toHaveAttribute("data-top", "food");
    expect(screen.getByText("Legs")).toBeInTheDocument();
    expect(screen.getByText("2 of 2 exercises, 2 sets")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Food/ })).toHaveTextContent("kcal left");
    expect(screen.getByRole("button", { name: "Add food" })).toBeInTheDocument();
  });

  it("skips the workout on a rest day", async () => {
    freeze(THU);
    mockApi({ weights: [weighIn(THU)] });
    renderPage();
    expect(await screen.findByText("Rest day")).toBeInTheDocument();
    // A rest day is not a task. A button here would invent one.
    expect(screen.queryByRole("link", { name: /start|continue/i })).toBeNull();
  });

  it("opens Add food on Home", async () => {
    freeze(THU);
    mockApi({ weights: [weighIn(THU)] });
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Add food" }));
    expect(await screen.findByRole("dialog", { name: "Add food" })).toBeInTheDocument();
  });

  it("shows kcal eaten and Set targets without a target", async () => {
    freeze(THU);
    mockApi({ weights: [weighIn(THU)], targets: [] });
    const { container } = renderPage();
    // The visible unit; the link also carries it in words for screen readers.
    expect(await screen.findByText(/kcal eaten/, { selector: "span[aria-hidden='true']" })).toBeInTheDocument();
    expect(container.querySelector("[data-top]")).toHaveAttribute("data-top", "food");
    expect(screen.getByRole("link", { name: "Set targets" })).toHaveAttribute("href", "/nutrition");
  });

  it("never lets weigh-ins that failed to load claim the top slot", async () => {
    freeze(WED);
    mockApi({ weights: new ApiError(500, "boom") });
    renderPage();
    expect(await screen.findByRole("link", { name: /start workout/i })).toBeInTheDocument();
    expect(screen.getByText("Couldn't load your weight")).toBeInTheDocument();
  });

  // Deferred from #31: the default split named today's workout when the real one failed.
  it("names no workout and no weekly target when the split fails to load", async () => {
    freeze(WED);
    mockApi({ splitFails: true, weights: [weighIn(WED)], sessions: [session("2026-08-24", 3, "Push")] });
    renderPage();
    expect(await screen.findByText("Couldn't load your workout")).toBeInTheDocument();
    // No target: the count stands alone, not "1 of N".
    expect(screen.getByRole("img", { name: "1 session this week" })).toBeInTheDocument();
    expect(screen.queryByText("Legs")).toBeNull();
  });

  it("says the week couldn't load rather than counting no sessions", async () => {
    freeze(WED);
    mockApi({ weights: [weighIn(WED)], sessions: new ApiError(500, "boom") });
    renderPage();
    expect(await screen.findByText("Couldn't load your week")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: /sessions? this week/ })).toBeNull();
  });

  it("counts the week", async () => {
    freeze(WED);
    // Mon and Tue of this week; DEFAULT_SPLIT has five training days.
    mockApi({ weights: [weighIn(WED)], sessions: [session("2026-08-25", 2, "Pull"), session("2026-08-24", 3, "Push")] });
    renderPage();
    expect(await screen.findByRole("img", { name: "2 of 5 sessions this week" })).toBeInTheDocument();
  });

  it("shows today's habits", async () => {
    freeze(WED);
    mockApi({
      weights: [weighIn(WED)],
      habits: [{ id: "h1", user_id: "1", name: "Skincare", emoji: null, per_week: null, sort_order: 1, created_at: "", streak: 0, recent: [] }],
    });
    renderPage();
    expect(await screen.findByRole("button", { name: "Skincare" })).toBeInTheDocument();
  });

  // One filled white action in every state.
  it.each<[string, Overrides]>([
    ["weigh-in", { weights: [weighIn("2026-08-25")] }],
    ["workout", { weights: [weighIn(WED)] }],
    ["food", { weights: [weighIn(WED)], sets: [set("Squat"), set("Lunge")] }],
  ])("keeps exactly one white action with the %s on top", async (top, data) => {
    freeze(WED);
    mockApi(data);
    const { container } = renderPage();
    await waitFor(() => expect(screen.queryByLabelText(/loading your day/i)).toBeNull());
    expect(container.querySelector("[data-top]")).toHaveAttribute("data-top", top);
    expect(container.querySelectorAll("button.bg-accent, a.bg-accent")).toHaveLength(1);
    // And that one is inside the item on top, not a stop below it.
    expect(container.querySelector(`[data-item="${top}"] .bg-accent`)).not.toBeNull();
    cleanup();
  });

  // An app left open rolls to the new day.
  it("rolls over at midnight, and puts the weigh-in back on top", async () => {
    freeze(WED);
    mockApi({ weights: [weighIn(WED)] });
    const { container } = renderPage();
    expect(await screen.findByRole("link", { name: /start workout/i })).toBeInTheDocument();
    vi.setSystemTime(new Date(2026, 7, 27, 7));
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(await screen.findByLabelText("Today's weight (kg)")).toBeInTheDocument();
    expect(container.querySelector("[data-top]")).toHaveAttribute("data-top", "weigh-in");
  });

  it("shows a cardio-only day as done, and puts food on top", async () => {
    freeze(WED);
    mockApi({
      weights: [weighIn(WED)],
      cardio: [{ id: "c1", user_id: "1", session_id: "s1", exercise: "Treadmill", distance_miles: null, duration_minutes: 20, speed: null, incline: null, calories_burned: null }],
    });
    const { container } = renderPage();
    expect(await screen.findByText("Done")).toBeInTheDocument();
    expect(container.querySelector("[data-top]")).toHaveAttribute("data-top", "food");
    expect(screen.getByText("Cardio only")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add food" })).toBeInTheDocument();
  });
});
