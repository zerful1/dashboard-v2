import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { HistoryTab } from "../src/features/gym/HistoryTab";
import { monthLabels, trainedDay } from "../src/features/gym/TrainingGrid";
import { DEFAULT_SPLIT, gridSince, shiftISO } from "@dashboard/shared";
import { listDate } from "../src/lib/dates";
import { createQueryClient } from "../src/lib/queryClient";
import * as apiModule from "../src/lib/api";
import { toast } from "sonner";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
// Mutable so one test can render with NO user; vi.mock is hoisted above every import.
const auth = vi.hoisted(() => ({
  user: { id: "u1", email: "a@b.com" } as { id: string; email: string } | null,
}));
vi.mock("@/auth/AuthProvider", () => ({
  useAuth: () => ({ user: auth.user, loading: false }),
}));

const session = (id: string, date: string, dayName: string, lifts = 5, sets = 16, volume_kg = 0) => ({
  id, user_id: "u1", date, day_type: 1, day_name: dayName, notes: null, created_at: "", lifts, sets, volume_kg,
});
const aSet = (n: number, reps = 5) => ({
  id: `s${n}`, user_id: "u1", session_id: "a", exercise_name: "Squat", set_number: n,
  weight_kg: 100, reps, reps_left: null, reps_right: null, is_bodyweight: false,
});

/** By path, longest prefix first: the grid asks for sessions with `since`, and for one before those; the list with neither. */
function mockByPath(routes: { list?: unknown[]; grid?: unknown[]; earlier?: unknown[]; timeOff?: unknown[]; detail?: unknown; dayNames?: string[] }) {
  vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
    if (path.startsWith("/api/time-off")) return (routes.timeOff ?? []) as never;
    if (path.startsWith("/api/split")) return DEFAULT_SPLIT as never;
    if (path.startsWith("/api/workouts/day-names")) return (routes.dayNames ?? ["Legs"]) as never;
    if (path.startsWith("/api/workouts/session-detail")) return (routes.detail ?? { sets: [], cardio: [] }) as never;
    if (path.startsWith("/api/workouts/sessions?limit=1&")) return (routes.earlier ?? [session("old", "2026-01-05", "Legs")]) as never;
    if (path.startsWith("/api/workouts/sessions")) return (path.includes("since=") ? routes.grid ?? [] : routes.list ?? []) as never;
    throw new Error(`unmocked path: ${path}`);
  });
}

function freeze() {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 7, 26, 12)); // Wed 2026-08-26
}

const plain = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
function renderTab(onEdit = vi.fn(), qc = plain()) {
  render(
    <QueryClientProvider client={qc}>
      <HistoryTab onEditInLog={onEdit} />
    </QueryClientProvider>,
  );
  return onEdit;
}

const grid = () => within(screen.getByRole("group", { name: /last 12 weeks/i }));
/** A session's row, by its date: the weekday sits on its own line inside it. */
const rowOf = async (date: string) =>
  (await screen.findAllByText(listDate(date, date))).map((e) => e.closest("button")).find((b) => b !== null)!;
/** jsdom has no media queries, so a test is a phone unless it says otherwise. */
function desktop() {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(min-width: 64rem)", addEventListener() {}, removeEventListener() {} }));
}

afterEach(() => {
  auth.user = { id: "u1", email: "a@b.com" };
  onlineManager.setOnline(true);
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("the grid by the keyboard", () => {
  const days = ["2026-08-03", "2026-08-06", "2026-08-10", "2026-08-20", "2026-08-24"];
  it.each([
    ["2026-08-10", "ArrowUp", "2026-08-06"],
    ["2026-08-10", "ArrowDown", "2026-08-20"],
    ["2026-08-10", "ArrowLeft", "2026-08-03"],
    // Nothing on the 17th: the 20th is the nearest to it.
    ["2026-08-10", "ArrowRight", "2026-08-20"],
    ["2026-08-24", "ArrowRight", undefined],
    ["2026-08-03", "ArrowUp", undefined],
    ["2026-08-10", "Enter", undefined],
  ])("goes from %s by %s to %s", (from, key, to) => expect(trainedDay(days, from, key)).toBe(to));

  it("is one stop for Tab, the newest day trained, with the others on the arrows", async () => {
    freeze();
    const all = [session("a", "2026-08-24", "Legs"), session("b", "2026-08-17", "Push"), session("c", "2026-08-13", "Pull")];
    mockByPath({ list: all, grid: all });
    renderTab();
    await waitFor(() => expect(grid().getAllByRole("button")).toHaveLength(3));
    const [oldest, middle, newest] = grid().getAllByRole("button");
    expect([oldest, middle, newest].map((b) => b!.tabIndex)).toEqual([-1, -1, 0]);
    newest!.focus();
    await userEvent.keyboard("{ArrowLeft}");
    expect(middle).toHaveFocus();
    await userEvent.keyboard("{ArrowUp}{ArrowUp}");
    expect(oldest).toHaveFocus();
    expect(oldest).toHaveAttribute("tabindex", "0");
  });
});

describe("History, the list", () => {
  it("shows the sets and total weight lifted, rounded to a kilogram", async () => {
    mockByPath({ list: [session("a", "2026-08-16", "Legs", 5, 15, 7419.6), session("b", "2026-08-15", "Push", 1, 1, 400)] });
    renderTab();
    const first = within(await rowOf("2026-08-16"));
    expect(first.getByText("7,420")).toBeInTheDocument();
    expect(first.getByText("kg, 15 sets")).toBeInTheDocument();
    const second = within(await rowOf("2026-08-15"));
    expect(second.getByText("400")).toBeInTheDocument();
    expect(second.getByText("kg, 1 set")).toBeInTheDocument();
  });

  it("lists bodyweight-only sessions with their lifts and sets, and Cardio for one without sets", async () => {
    mockByPath({ list: [session("a", "2026-08-16", "Legs"), session("b", "2026-08-15", "Push", 0, 0)] });
    renderTab();
    expect(await screen.findByText("Sun 16 Aug")).toBeInTheDocument();
    expect(screen.getByText("5 lifts, 16 sets")).toBeInTheDocument();
    expect(screen.getByText("Cardio")).toBeInTheDocument();
  });

  it("shows Loading, not the empty state, while the query is disabled", async () => {
    auth.user = null;
    mockByPath({});
    renderTab();
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText(/No sessions logged yet/)).toBeNull();
  });

  it("loads the next page, and says in the button's place when it can't", async () => {
    const page = (from: number) => Array.from({ length: 20 }, (_, i) => session(`s${from + i}`, shiftISO("2026-08-16", -from - i), "Legs"));
    mockByPath({ list: page(0) });
    const answer = vi.mocked(apiModule.api).getMockImplementation()!;
    let down = true;
    vi.mocked(apiModule.api).mockImplementation(async (path: string, ...rest) => {
      if (!path.includes("offset=20")) return answer(path, ...rest);
      if (down) throw new apiModule.ApiError(500, "boom");
      return [session("last", "2026-07-20", "Legs")] as never;
    });
    // The app's own client, for what it says about a failed read.
    renderTab(vi.fn(), createQueryClient());
    await userEvent.click(await screen.findByRole("button", { name: "Load more" }));
    const failed = await screen.findByRole("button", { name: "Couldn't load more. Retry" }, { timeout: 4000 });
    expect(await rowOf("2026-08-16")).toBeInTheDocument();
    // What is listed isn't out of date.
    expect(toast.error).not.toHaveBeenCalled();
    down = false;
    await userEvent.click(failed);
    expect(await rowOf("2026-07-20")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /load more/i })).toBeNull();
  });

  it("says the sessions failed to load, never that there are none", async () => {
    mockByPath({});
    const answer = vi.mocked(apiModule.api).getMockImplementation()!;
    vi.mocked(apiModule.api).mockImplementation(async (path: string, ...rest) => {
      if (path.startsWith("/api/workouts/sessions") && !path.includes("since=")) throw new apiModule.ApiError(500, "boom");
      return answer(path, ...rest);
    });
    renderTab();
    expect(await screen.findByText("Couldn't load your sessions")).toBeInTheDocument();
    expect(screen.queryByText(/No sessions logged yet/)).toBeNull();
  });

  it("says both couldn't load with no signal and nothing saved, and stops loading", async () => {
    mockByPath({});
    onlineManager.setOnline(false);
    renderTab();
    expect(screen.getByText("Couldn't load your training")).toBeInTheDocument();
    expect(screen.getByText("Couldn't load your sessions")).toBeInTheDocument();
    expect(screen.queryByText(/Loading|No sessions logged yet/)).toBeNull();
    expect(screen.queryByRole("status", { name: /loading/i })).toBeNull();
  });

  it("surfaces retired split names as chips without a hardcoded list", async () => {
    mockByPath({ dayNames: ["Legs", "Upper A"] });
    renderTab();
    expect(await screen.findByRole("button", { name: "Upper A" })).toBeInTheDocument();
  });
});

describe("History, dates", () => {
  // Load more reaches last year, and a date without its year reads as this one.
  it("shows the year on a session from another year", async () => {
    mockByPath({ list: [session("a", "2025-11-03", "Legs")] });
    renderTab();
    expect(await screen.findByText(/2025/)).toBeInTheDocument();
  });
});

describe("History, the 12-week grid", () => {
  it("shows the weekly average against the split's aim", async () => {
    freeze();
    const dates = ["2026-08-24", "2026-08-21", "2026-08-17", "2026-08-10", "2026-08-03", "2026-07-27"];
    mockByPath({ grid: dates.map((d, i) => session(String(i), d, "Pull")) });
    renderTab();
    expect(await screen.findByText("0.5")).toBeInTheDocument();
    expect(screen.getByText("last 12 weeks, aim 5")).toBeInTheDocument();
  });

  // Seven sessions in the first two weeks read "0.6 last 12 weeks, aim 5".
  it("averages a new account over the weeks it has, and says how many", async () => {
    freeze();
    const dates = ["2026-08-26", "2026-08-24", "2026-08-21", "2026-08-19", "2026-08-17", "2026-08-14", "2026-08-12"];
    mockByPath({ grid: dates.map((d) => session(d, d, "Pull")), earlier: [] });
    renderTab();
    expect(await screen.findByText("3.0")).toBeInTheDocument();
    expect(screen.getByText("last 2 weeks, aim 5")).toBeInTheDocument();
    expect(apiModule.api).toHaveBeenCalledWith("/api/workouts/sessions?limit=1&offset=7");
  });

  it("asks for nothing earlier when the first of the 12 weeks was trained in", async () => {
    freeze();
    mockByPath({ grid: ["2026-08-24", "2026-06-08"].map((d) => session(d, d, "Pull")) });
    renderTab();
    expect(await screen.findByText("last 12 weeks, aim 5")).toBeInTheDocument();
    expect(vi.mocked(apiModule.api).mock.calls.some(([path]) => path.includes("limit=1&"))).toBe(false);
  });

  it("names each trained day for screen readers, and hides the rest", async () => {
    freeze();
    mockByPath({ grid: [session("a", "2026-08-24", "Pull"), session("b", "2026-08-17", "Legs")] });
    renderTab();
    await screen.findByRole("group", { name: /last 12 weeks/i });
    const days = grid().getAllByRole("button");
    expect(days).toHaveLength(2);
    expect(days[1]).toHaveAccessibleName(`Mon 24 Aug, Pull`);
  });

  it("opens the session from a day with one", async () => {
    freeze();
    mockByPath({ grid: [session("a", "2026-08-24", "Pull")], detail: { sets: [aSet(1)], cardio: [] } });
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: `Mon 24 Aug, Pull` }));
    const sheet = await screen.findByRole("dialog", { name: "Pull" });
    expect(within(sheet).getByText("Mon 24 Aug")).toBeInTheDocument();
  });

  it("narrows the list to a day with two sessions, and clears it", async () => {
    freeze();
    const two = [session("a", "2026-08-24", "Pull"), session("b", "2026-08-24", "Legs")];
    mockByPath({ grid: two, list: [...two, session("c", "2026-08-20", "Push")] });
    renderTab();
    await screen.findByText("Thu 20 Aug");
    await userEvent.click(screen.getByRole("button", { name: `Mon 24 Aug, Pull and Legs` }));
    expect(screen.queryByText("Thu 20 Aug")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /^Show every day, not just / }));
    expect(await screen.findByText("Thu 20 Aug")).toBeInTheDocument();
  });
});

describe("History, the grid's labels", () => {
  const parts = (name: string) => [...document.querySelectorAll(`[data-part="${name}"]`)].map((e) => e.textContent);

  it("puts weekday initials down the side and each month over the week holding its 1st", async () => {
    freeze();
    mockByPath({ grid: [] });
    renderTab();
    await screen.findByRole("group", { name: /last 12 weeks/i });
    expect(parts("weekday")).toEqual(["M", "T", "W", "T", "F", "S", "S"]);
    // The grid starts on Mon 8 Jun; 1 Jul is in the week of 29 Jun, 1 Aug in the week of 27 Jul.
    expect(parts("month")).toEqual(["Jun", "", "", "Jul", "", "", "", "Aug", "", "", "", ""]);
  });

  it("leaves out a first month with no room, and one that has not begun", () => {
    const week = (monday: string, future = false) => Array.from({ length: 7 }, (_, i) => ({ date: shiftISO(monday, i), future }));
    expect(monthLabels([week("2026-06-22"), week("2026-06-29"), week("2026-07-06")])).toEqual([null, "Jul", null]);
    expect(monthLabels([week("2026-06-15"), week("2026-06-22"), week("2026-06-29", true)])).toEqual(["Jun", null, null]);
  });
});

describe("History, the session sheet", () => {
  it("hands the session back for editing and closes", async () => {
    mockByPath({ list: [session("a", "2026-08-16", "Legs")] });
    const onEdit = renderTab();
    await userEvent.click(await screen.findByText("Sun 16 Aug"));
    await userEvent.click(await screen.findByRole("button", { name: /edit in log/i }));
    await waitFor(() =>
      expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ id: "a", date: "2026-08-16", day_type: 1 })),
    );
  });

});

describe("History, a session's sets", () => {
  const set = (exercise_name: string, n: number, more: object = {}) => ({ ...aSet(n), id: `${exercise_name}${n}`, exercise_name, ...more });
  const open = async (sets: object[]) => {
    mockByPath({ list: [session("a", "2026-08-16", "Legs")], detail: { sets, cardio: [] } });
    renderTab();
    await userEvent.click(await screen.findByText("Sun 16 Aug"));
    await screen.findByText((sets[0] as { exercise_name: string }).exercise_name);
    return (name: string) => screen.getByText(name).closest("li")!;
  };
  const shown = (row: HTMLElement) => within(row).getAllByRole("listitem").map((c) => c.textContent);

  // v1 showed four, whatever there was.
  it("shows every set there is, each on one line", async () => {
    const row = await open([1, 2, 3, 4, 5, 6].map((n) => set("Squat", n)));
    const sets = within(row("Squat")).getAllByRole("listitem");
    expect(sets).toHaveLength(6);
    // "100 × 8" broke onto two lines.
    for (const s of sets) expect(s).toHaveClass("whitespace-nowrap");
  });

  // Set 2 was deleted: shown by position, set 3 would pass for it.
  it("gives a lift nothing past its last set, and keeps a gap where one was deleted", async () => {
    const row = await open([set("Squat", 1), set("Squat", 2), set("Squat", 3), set("Curl", 1), set("Row", 1), set("Row", 3, { reps: 6 })]);
    expect(shown(row("Squat"))).toEqual(["100 × 5", "100 × 5", "100 × 5"]);
    expect(shown(row("Curl"))).toEqual(["100 × 5"]);
    expect(shown(row("Row"))).toEqual(["100 × 5", "—", "100 × 6"]);
  });

  // Beside the widths, in ems, of Mona Sans at 75%, as a browser draws them.
  it("sizes each lift's sets by its longest", async () => {
    const row = await open([
      set("Curl", 1, { weight_kg: 20, reps: 10 }),
      set("Dips", 1, { is_bodyweight: true, weight_kg: 102.5, reps: 12 }),
      set("Dips", 2, { is_bodyweight: true, weight_kg: 0, reps: 8 }),
      set("Lunge", 1, { weight_kg: 102.5, reps_left: 12, reps_right: 11 }),
    ]);
    const near = (name: string, drawn: number) => Math.abs(Number(row(name).style.getPropertyValue("--em")) / drawn - 1) < 0.05;
    // Two sides stand on two smaller lines, so they are no wider than a short set.
    expect([near("Curl", 2.83), near("Dips", 5.43), near("Lunge", 2.14)]).toEqual([true, true, true]);
    expect(screen.getByText("BW+102.5 × 12").className).toContain("var(--em)");
  });
});

describe("History on a desktop", () => {
  it("shows the newest session beside the list, then the one chosen, with no sheet", async () => {
    desktop();
    mockByPath({ list: [session("a", "2026-08-16", "Legs"), session("b", "2026-08-15", "Push")] });
    const onEdit = renderTab();
    expect(await screen.findByRole("heading", { level: 2, name: "Legs" })).toBeInTheDocument();
    await userEvent.click(await rowOf("2026-08-15"));
    expect(screen.getByRole("heading", { level: 2, name: "Push" })).toBeInTheDocument();
    expect(await rowOf("2026-08-15")).toHaveAttribute("aria-current", "true");
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /edit in log/i }));
    expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ id: "b" }));
  });
});

describe("History, a session in full", () => {
  it("writes cardio and two-sided reps without the middle dot", async () => {
    mockByPath({
      list: [session("a", "2026-08-16", "Legs")],
      detail: {
        sets: [{ ...aSet(1), reps_left: 9, reps_right: 8 }],
        cardio: [{ id: "c", user_id: "u1", session_id: "a", exercise: "Treadmill", distance_miles: 3, duration_minutes: 30, speed: null, incline: null, calories_burned: null }],
      },
    });
    renderTab();
    await userEvent.click(await rowOf("2026-08-16"));
    expect(await screen.findByText("Treadmill")).toBeInTheDocument();
    expect(screen.getByText("3 mi, 30 min")).toBeInTheDocument();
    expect(screen.getByText("L9 R8").closest("li")).toHaveTextContent("100 ×L9 R8");
    // Seen as well as heard: "100" over "L9 R8" read as two numbers.
    expect(screen.getByText("L9 R8").closest("li")!.querySelector(".sr-only")).toBeNull();
  });
});

// The grid is keyed by the day it starts on, which moves daily.
describe("History, offline on a new day", () => {
  afterEach(() => onlineManager.setOnline(true));

  it("shows the last 12 weeks from yesterday's answer", async () => {
    freeze();
    mockByPath({ grid: [] });
    onlineManager.setOnline(false);
    const yesterday = [session("a", "2026-08-24", "Legs"), session("b", "2026-08-25", "Pull")];
    const qc = plain();
    qc.setQueryData(["trainingGrid", "u1", gridSince("2026-08-25")], { sessions: yesterday, first: null });
    renderTab(vi.fn(), qc);
    expect(await screen.findByRole("region", { name: "Last 12 weeks" })).toBeInTheDocument();
    expect(screen.queryByLabelText(/loading your training/i)).toBeNull();
  });
});

describe("History, with time off", () => {
  it("leaves the days off out of the sessions a week", async () => {
    freeze();
    // Six sessions over 84 days, 42 of them off.
    const sessions = ["2026-08-03", "2026-08-05", "2026-08-07", "2026-08-10", "2026-08-12", "2026-08-14"].map((d) => session(d, d, "Legs"));
    mockByPath({ grid: sessions, timeOff: [{ id: "o", user_id: "u1", start_date: "2026-06-10", end_date: "2026-07-21", reason: null, created_at: "" }] });
    renderTab();
    expect(await screen.findByText("1.0")).toBeInTheDocument();
  });
});
