import { describe, it, expect, vi, afterEach } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { onlineManager, QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { DEFAULT_SPLIT, type LiftProgress, type LiftSetRow } from "@dashboard/shared";
import { Announcer } from "../src/components/ui/Announcer";
import { StatsTab } from "../src/features/gym/StatsTab";
import { createQueryClient } from "../src/lib/queryClient";
import * as apiModule from "../src/lib/api";
import { ApiError } from "../src/lib/api";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }),
}));

const best = (weight_kg: number, reps: number, date = "2026-10-02") =>
  ({ date, weight_kg, reps, reps_left: null, reps_right: null, is_bodyweight: false });
const lift = (name: string, over: Partial<LiftProgress>): LiftProgress => ({
  name, status: "stalled", best: best(70, 8), change: null, weeksSinceBest: null, lastDate: "2026-10-02", days: [], ...over,
});
const LIFTS: LiftProgress[] = [
  lift("Lat Pulldown", { status: "moving", change: 0.04, best: best(75, 8) }),
  lift("Chest Fly", { status: "new" }),
  lift("Preacher Curl", { status: "stalled", weeksSinceBest: 7 }),
  lift("Face Pull", { status: "back", change: -0.06 }),
  lift("Seated Row (old)", { status: "old", best: null, lastDate: "2025-03-02" }),
];
const row = (date: string, weight: number, reps: number, set_number = 1, session = date): LiftSetRow => ({
  session_id: session, date, day_name: "Pull", exercise_name: "Lat Pulldown", set_number, weight_kg: weight, reps,
  reps_left: null, reps_right: null, is_bodyweight: false,
});

/** By path, longest prefix first. A function answers per call. */
function mockApi(routes: Record<string, unknown | (() => unknown)>) {
  vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
    const hit = Object.entries(routes).find(([p]) => path.startsWith(p));
    if (!hit && path.startsWith("/api/split")) return DEFAULT_SPLIT as never;
    if (!hit) throw new Error(`unmocked path: ${path}`);
    return (typeof hit[1] === "function" ? await (hit[1] as () => unknown)() : hit[1]) as never;
  });
}

function freeze() {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 9, 6, 12)); // Tue 2026-10-06
}

/** Inside a <main> standing in for the page's scroll container (PagePanel), whose scrollTop is recorded. */
function renderTab(seed?: (qc: QueryClient) => void) {
  const qc = createQueryClient();
  const def = qc.getDefaultOptions();
  qc.setDefaultOptions({ ...def, queries: { ...def.queries, retry: false } });
  seed?.(qc);
  const { container } = render(
    <main>
      <QueryClientProvider client={qc}>
        <StatsTab />
      </QueryClientProvider>
    </main>,
  );
  const main = container.querySelector("main")!;
  // jsdom does no layout, so scrollTop is recorded rather than computed.
  let top = 0;
  Object.defineProperty(main, "scrollTop", { get: () => top, set: (v: number) => { top = v; }, configurable: true });
  return { main };
}

const group = (name: string) => within(screen.getByRole("region", { name }));

/** jsdom has no media queries, so a test is a phone unless it says otherwise. */
function desktop() {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(min-width: 64rem)", addEventListener() {}, removeEventListener() {} }));
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Stats, the overview", () => {
  it("groups lifts as moving, new, stalled and going back, with their badges", async () => {
    mockApi({ "/api/workouts/progress": LIFTS });
    renderTab();
    await screen.findByRole("region", { name: "Moving" });
    expect(group("Moving").getAllByRole("button").map((b) => b.textContent)).toEqual([
      expect.stringContaining("Lat Pulldown"),
    ]);
    expect(group("New").getAllByRole("button").map((b) => b.textContent)).toEqual([expect.stringContaining("Chest Fly")]);
    // The arrow is said as a word: read out as it is, it is "black up-pointing triangle".
    expect(group("Moving").getByRole("button", { name: /Lat Pulldown.* up 4%/ })).toHaveTextContent("▲");
    expect(group("Stalled").getByText("No best in 7 wk")).toBeInTheDocument();
    expect(group("Going back").getByRole("button", { name: / down 6%/ })).toHaveTextContent("▼");
    expect(screen.getByText(/Best 75 × 8/)).toBeInTheDocument();
  });

  it("folds lifts not trained lately away, and unfolds them on tap", async () => {
    mockApi({ "/api/workouts/progress": LIFTS });
    renderTab();
    const fold = await screen.findByRole("button", { name: "Not lately 1" });
    expect(fold).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Seated Row (old)")).toBeNull();
    await userEvent.click(fold);
    expect(screen.getByText("Seated Row (old)")).toBeInTheDocument();
    expect(screen.getByText(/^Last /)).toBeInTheDocument();
  });

  it("leaves out an empty group", async () => {
    mockApi({ "/api/workouts/progress": LIFTS.filter((l) => l.status !== "back") });
    renderTab();
    await screen.findByRole("region", { name: "Moving" });
    expect(screen.queryByRole("region", { name: "Going back" })).toBeNull();
  });

  it("searches across every group, Not lately included", async () => {
    mockApi({ "/api/workouts/progress": LIFTS });
    renderTab();
    await userEvent.type(await screen.findByRole("textbox", { name: "Search lifts" }), "row");
    expect(screen.getByText("Seated Row (old)")).toBeInTheDocument();
    expect(screen.queryByText("Lat Pulldown")).toBeNull();
    expect(screen.queryByRole("region", { name: "Moving" })).toBeNull();
  });

  it("says when nothing matches the search", async () => {
    mockApi({ "/api/workouts/progress": LIFTS });
    renderTab();
    await userEvent.type(await screen.findByRole("textbox", { name: "Search lifts" }), "zzz");
    expect(screen.getByText(/No lifts match/)).toBeInTheDocument();
  });

  // The line stands under the box, where a screen reader hears nothing of it.
  it("reads out what the search found, once the typing has stopped", async () => {
    mockApi({ "/api/workouts/progress": LIFTS });
    render(<Announcer />);
    renderTab();
    const said = document.getElementById("announcer");
    const box = await screen.findByRole("textbox", { name: "Search lifts" });
    await userEvent.type(box, "row");
    expect(said).toBeEmptyDOMElement();
    await waitFor(() => expect(said).toHaveTextContent("1 lift found"), { timeout: 2000 });
    await userEvent.type(box, "zzz");
    await waitFor(() => expect(said).toHaveTextContent("No matches"), { timeout: 2000 });
  });

  it("prompts when there are no lifts", async () => {
    mockApi({ "/api/workouts/progress": [] });
    renderTab();
    expect(await screen.findByText("Log some sets and your lifts will show here.")).toBeInTheDocument();
  });

  it("shows the spinner, not the empty state, while loading", async () => {
    mockApi({ "/api/workouts/progress": () => new Promise(() => {}) });
    renderTab();
    expect(await screen.findByLabelText(/loading your lifts/i)).toBeInTheDocument();
    expect(screen.queryByText(/Log some sets/)).toBeNull();
  });

  it("says when the lifts fail to load", async () => {
    mockApi({ "/api/workouts/progress": () => { throw new ApiError(500, "boom"); } });
    renderTab();
    expect(await screen.findByText("Couldn't load your lifts")).toBeInTheDocument();
  });
});

describe("Stats, a lift's detail", () => {
  it("opens a lift, and comes back to the overview with the search kept", async () => {
    freeze();
    mockApi({ "/api/workouts/progress": LIFTS, "/api/workouts/stats": [row("2026-10-02", 75, 8)] });
    renderTab();
    await userEvent.type(await screen.findByRole("textbox", { name: "Search lifts" }), "lat");
    await userEvent.click(screen.getByRole("button", { name: /Lat Pulldown/ }));
    expect(await screen.findByRole("heading", { name: "Lat Pulldown" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByRole("textbox", { name: "Search lifts" })).toHaveValue("lat");
  });

  it("shows the best, and the all-time line only when it is higher", async () => {
    freeze();
    mockApi({
      "/api/workouts/progress": LIFTS,
      "/api/workouts/stats": [row("2025-03-14", 100, 5), row("2026-09-01", 70, 8), row("2026-10-02", 75, 8)],
    });
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: /Lat Pulldown/ }));
    expect(within(await screen.findByRole("region", { name: "Best" })).getByText("75 × 8")).toBeInTheDocument();
    expect(screen.getByText(/All-time: 100 × 5/)).toBeInTheDocument();
  });

  it("leaves the all-time line out when the span holds the best", async () => {
    freeze();
    mockApi({ "/api/workouts/progress": LIFTS, "/api/workouts/stats": [row("2026-09-01", 70, 8), row("2026-10-02", 75, 8)] });
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: /Lat Pulldown/ }));
    expect(within(await screen.findByRole("region", { name: "Best" })).getByText("75 × 8")).toBeInTheDocument();
    expect(screen.queryByText(/All-time/)).toBeNull();
  });

  it("lists five recent sessions set by set, then all of them on Show all", async () => {
    freeze();
    const dates = ["2026-08-04", "2026-08-11", "2026-08-18", "2026-08-25", "2026-09-01", "2026-09-08", "2026-09-15"];
    mockApi({
      "/api/workouts/progress": LIFTS,
      "/api/workouts/stats": dates.flatMap((d) => [row(d, 70, 8, 1), row(d, 70, 7, 2)]),
    });
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: /Lat Pulldown/ }));
    const recent = within(await screen.findByRole("region", { name: "Recent sessions" }));
    expect(recent.getByRole("heading", { name: "Recent sessions" })).toBeInTheDocument();
    expect(recent.getByText("7 in all")).toBeInTheDocument();
    // Each set is its own element, so a row is read whole: its two sets, in order, and nothing else.
    const rows = () => recent.queryAllByText("70 × 8").map((set) => set.parentElement!.textContent!.trim().replace(/\s+/g, " "));
    expect(rows()).toEqual(Array(5).fill("70 × 8 70 × 7"));
    await userEvent.click(recent.getByRole("button", { name: "Show all" }));
    expect(rows()).toEqual(Array(7).fill("70 × 8 70 × 7"));
  });

  it("reads a bodyweight-only lift in reps", async () => {
    freeze();
    const bw = (date: string, reps: number) => ({ ...row(date, 0, reps), is_bodyweight: true });
    mockApi({ "/api/workouts/progress": LIFTS, "/api/workouts/stats": [bw("2026-09-01", 9), bw("2026-10-02", 11)] });
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: /Lat Pulldown/ }));
    expect(within(await screen.findByRole("region", { name: "Best" })).getByText("BW × 11")).toBeInTheDocument();
  });

  // Closing a lift must leave the list as it was: unfolded, at the same place.
  it("keeps Not lately open, and your place in the list, coming back from a lift", async () => {
    freeze();
    mockApi({ "/api/workouts/progress": LIFTS, "/api/workouts/stats": [row("2025-03-01", 60, 8)] });
    const { main } = renderTab();
    await userEvent.click(await screen.findByRole("button", { name: /Not lately/ }));
    main.scrollTop = 420;
    await userEvent.click(screen.getByRole("button", { name: /Seated Row \(old\)/ }));
    await screen.findByRole("dialog", { name: "Seated Row (old)" });
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByRole("button", { name: /Not lately/ })).toHaveAttribute("aria-expanded", "true");
    expect(main.scrollTop).toBe(420);
  });

  // Lifts from the v1 era have nothing in the span, and once said "Not enough sessions".
  it("charts an old lift's whole history", async () => {
    freeze();
    mockApi({
      "/api/workouts/progress": LIFTS,
      "/api/workouts/stats": [row("2025-03-01", 60, 8), row("2025-03-08", 62.5, 8), row("2025-03-15", 65, 8)],
    });
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: /Not lately/ }));
    await userEvent.click(screen.getByRole("button", { name: /Seated Row \(old\)/ }));
    expect(await screen.findByRole("slider", { name: /all history/i })).toBeInTheDocument();
    expect(screen.queryByText(/Not enough sessions/)).toBeNull();
  });

  it("says what the lift works while its sets are on their way", async () => {
    freeze();
    mockApi({ "/api/workouts/progress": LIFTS, "/api/exercises/muscles": [], "/api/workouts/stats": () => new Promise(() => {}) });
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: /Lat Pulldown/ }));
    expect(await screen.findByRole("button", { name: /^Works lats/ })).toBeInTheDocument();
    expect(screen.getByRole("status", { name: "Loading the lift" })).toBeInTheDocument();
  });

  it("says so when the lift fails to load", async () => {
    freeze();
    mockApi({ "/api/workouts/progress": LIFTS, "/api/workouts/stats": () => { throw new ApiError(500, "boom"); } });
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: /Lat Pulldown/ }));
    await waitFor(() => expect(screen.getByText("Couldn't load this lift")).toBeInTheDocument());
  });
});

describe("Stats, the training-day filter", () => {
  const BY_DAY: LiftProgress[] = [
    lift("Lat Pulldown", { status: "moving", change: 0.04, days: ["Pull"] }),
    lift("Barbell Row", { days: ["Pull", "Upper A"] }),
    lift("Squat", { days: ["Legs"] }),
    lift("Old Curl", { status: "old", lastDate: "2025-03-02", days: [] }),
  ];
  const chips = () => within(screen.getByRole("group", { name: "Training day" }));

  it("offers All and the split's days that have lifts, in the split's order", async () => {
    mockApi({ "/api/workouts/progress": BY_DAY });
    renderTab();
    await screen.findByRole("group", { name: "Training day" });
    const inSplit = DEFAULT_SPLIT.days.map((d) => d.label).filter((l) => l === "Pull" || l === "Legs");
    expect(chips().getAllByRole("button").map((b) => b.textContent)).toEqual(["All", ...inSplit]);
    expect(chips().getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
  });

  it("narrows to a day's lifts, and together with search", async () => {
    mockApi({ "/api/workouts/progress": BY_DAY });
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Pull" }));
    expect(screen.getByText("Lat Pulldown")).toBeInTheDocument();
    expect(screen.getByText("Barbell Row")).toBeInTheDocument();
    expect(screen.queryByText("Squat")).toBeNull();
    expect(screen.queryByRole("region", { name: "Not lately" })).toBeNull();
    await userEvent.type(screen.getByRole("textbox", { name: "Search lifts" }), "row");
    expect(screen.queryByText("Lat Pulldown")).toBeNull();
    expect(screen.getByText("Barbell Row")).toBeInTheDocument();
    await userEvent.clear(screen.getByRole("textbox", { name: "Search lifts" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Search lifts" }), "squat");
    expect(screen.getByText("No Pull lifts match “squat”.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "All" }));
    expect(screen.getByText("Squat")).toBeInTheDocument();
  });

  it("keeps the day after opening a lift and coming back", async () => {
    mockApi({ "/api/workouts/progress": BY_DAY, "/api/workouts/stats": [row("2026-10-02", 75, 8)] });
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Pull" }));
    await userEvent.click(screen.getByRole("button", { name: /Lat Pulldown/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByRole("button", { name: "Pull" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText("Squat")).toBeNull();
  });

  it("has no chips when no lift belongs to one of the split's days", async () => {
    mockApi({ "/api/workouts/progress": [lift("Row", { days: ["Upper A"] })] });
    renderTab();
    expect(await screen.findByText("Row")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Training day" })).toBeNull();
  });

  // The default split's names would be wrong ones.
  it("has no chips when the split fails to load", async () => {
    mockApi({ "/api/split": () => { throw new ApiError(500, "boom"); }, "/api/workouts/progress": BY_DAY });
    renderTab();
    expect(await screen.findByText("Squat")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Training day" })).toBeNull();
  });
});

describe("Stats, a lift with weight added", () => {
  it("reads in added kg, set by set and on the chart", async () => {
    freeze();
    const bw = (date: string, kg: number, reps: number) => ({ ...row(date, kg, reps), is_bodyweight: true });
    mockApi({ "/api/workouts/progress": LIFTS, "/api/workouts/stats": [bw("2026-09-01", 0, 12), bw("2026-10-02", 10, 5)] });
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: /Lat Pulldown/ }));
    const bestOf = within(await screen.findByRole("region", { name: "Best" }));
    expect(bestOf.getByText("BW+10 × 5")).toBeInTheDocument();
    expect(screen.getByRole("slider", { name: /^Most added weight/ })).toBeInTheDocument();
  });
});

describe("Stats on a desktop", () => {
  it("shows the first lift beside the list, and whichever is chosen, with no sheet", async () => {
    desktop();
    freeze();
    mockApi({ "/api/workouts/progress": [LIFTS[2]!, LIFTS[0]!], "/api/workouts/stats": [row("2026-10-02", 75, 8)] });
    renderTab();
    // The first of the list as drawn (Moving before Stalled), not the first the server sent.
    expect(await screen.findByRole("heading", { level: 2, name: "Lat Pulldown" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Lat Pulldown/ })).toHaveAttribute("aria-current", "true");
    await userEvent.click(screen.getByRole("button", { name: /Preacher Curl/ }));
    expect(screen.getByRole("heading", { level: 2, name: "Preacher Curl" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Preacher Curl/ })).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("button", { name: /^Lat Pulldown/ })).not.toHaveAttribute("aria-current");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

// The overview is keyed by today, so a new day is a key with nothing cached.
describe("Stats, offline on a new day", () => {
  afterEach(() => onlineManager.setOnline(true));

  it("shows yesterday's overview until today's arrives", async () => {
    freeze();
    mockApi({ "/api/workouts/progress": [lift("Chest Fly", { status: "new" })] });
    onlineManager.setOnline(false);
    renderTab((qc) => qc.setQueryData(["liftProgress", "u1", "2026-10-05"], LIFTS));
    expect(await screen.findByRole("region", { name: "Moving" })).toBeInTheDocument();
    expect(screen.getByText("Lat Pulldown")).toBeInTheDocument();
    // The positive complement: back online, today's replaces it.
    act(() => onlineManager.setOnline(true));
    await waitFor(() => expect(screen.queryByText("Lat Pulldown")).toBeNull());
    expect(screen.getByText("Chest Fly")).toBeInTheDocument();
  });

  it("never stands in another account's overview", async () => {
    freeze();
    mockApi({ "/api/workouts/progress": [] });
    onlineManager.setOnline(false);
    renderTab((qc) => qc.setQueryData(["liftProgress", "u2", "2026-10-05"], LIFTS));
    expect(await screen.findByText("Couldn't load your lifts")).toBeInTheDocument();
    expect(screen.queryByText("Lat Pulldown")).toBeNull();
  });

  // A query waiting for a signal is still pending, and its spinner would never end.
  it("says a lift can't be loaded, still says what it works, and loads it once there's a signal", async () => {
    freeze();
    mockApi({ "/api/workouts/progress": LIFTS, "/api/workouts/stats": [row("2026-10-02", 75, 8)] });
    onlineManager.setOnline(false);
    renderTab((qc) => {
      qc.setQueryData(["liftProgress", "u1", "2026-10-06"], LIFTS);
      qc.setQueryData(["exerciseMuscles", "u1"], []);
    });
    await userEvent.click(await screen.findByRole("button", { name: /Lat Pulldown/ }));
    const sheet = within(await screen.findByRole("dialog"));
    expect(await sheet.findByText("Couldn't load this lift")).toBeInTheDocument();
    expect(sheet.queryByRole("status")).toBeNull();
    expect(sheet.getByRole("button", { name: /^Works lats/ })).toBeInTheDocument();
    act(() => onlineManager.setOnline(true));
    expect(await sheet.findByText("75 × 8", { selector: "p" })).toBeInTheDocument();
    expect(sheet.queryByText("Couldn't load this lift")).toBeNull();
  });
});
