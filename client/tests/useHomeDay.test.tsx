import { describe, it, expect, vi, afterEach } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { onlineManager, QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { DEFAULT_SPLIT } from "@dashboard/shared";
import { useHomeDay } from "../src/hooks/useHomeDay";
import { createQueryClient } from "../src/lib/queryClient";
import * as apiModule from "../src/lib/api";
import { ApiError } from "../src/lib/api";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }),
}));

// DEFAULT_SPLIT is Monday-first [3,2,1,'rest',5,4,'rest']: Wednesday is Legs (1), Thursday rests.
const WED = "2026-08-26";
const THU = "2026-08-27";
const weighIn = (date: string) => ({ id: `w-${date}`, user_id: "u1", date, weight_kg: 80.6, notes: null, created_at: "" });
const exercise = (name: string) => ({ id: name, user_id: "u1", day_type: 1, exercise_name: name, sort_order: 1 });
const set = (name: string) => ({
  id: `${name}-${Math.random()}`, user_id: "u1", session_id: "s1", exercise_name: name, set_number: 1,
  weight_kg: 100, reps: 5, reps_left: null, reps_right: null, is_bodyweight: false,
});
const session = (date: string, dayType: number, dayName: string) => ({
  id: `s-${date}-${dayType}`, user_id: "u1", date, day_type: dayType, day_name: dayName, notes: null, created_at: `${date}T07:00:00Z`,
});
const treadmill = { id: "c1", user_id: "u1", session_id: "s1", exercise: "Treadmill", distance_miles: null, duration_minutes: 20, speed: null, incline: null, calories_burned: null };
const NEVER = () => new Promise(() => {});

interface Data {
  split?: () => unknown;
  sessions?: unknown[];
  cardio?: () => unknown;
  weights?: () => unknown;
  exercises?: unknown[];
  sets?: () => unknown;
  timeOff?: unknown[];
  /** A path prefix that never answers. */
  pending?: string;
  /** While `now` is true, today's own sources fail: a refetch after the data arrived. */
  down?: { now: boolean };
}

/** The sources Home shows a failure for, which a flaky refetch can fail. */
const REFETCHED = ["/api/weight", "/api/nutrition/diary", "/api/nutrition/targets", "/api/exercises", "/api/workouts/session?", "/api/workouts/sets"];

/** By path, longest prefix first (CLAUDE.md). Returns every path asked for. */
function mockApi(d: Data = {}) {
  const calls: string[] = [];
  const routes: [string, () => unknown][] = [
    ["/api/split", d.split ?? (() => DEFAULT_SPLIT)],
    ["/api/workouts/sessions", () => d.sessions ?? []],
    ["/api/workouts/session?", () => ({ id: "s1", user_id: "u1", date: WED, day_type: 1, day_name: "Legs", notes: null, created_at: "" })],
    ["/api/workouts/sets", d.sets ?? (() => [])],
    ["/api/exercises", () => d.exercises ?? [exercise("Squat"), exercise("Lunge")]],
    ["/api/cardio", d.cardio ?? (() => [])],
    ["/api/weight", d.weights ?? (() => [])],
    ["/api/nutrition/diary", () => []],
    ["/api/nutrition/targets", () => []],
    ["/api/goals", () => []],
    ["/api/time-off", () => d.timeOff ?? []],
  ];
  vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
    calls.push(path);
    if (d.pending && path.startsWith(d.pending)) return (await NEVER()) as never;
    if (d.down?.now && REFETCHED.some((p) => path.startsWith(p))) throw new ApiError(500, "down");
    const hit = routes.find(([p]) => path.startsWith(p));
    if (!hit) throw new Error(`unexpected ${path}`);
    return (await hit[1]()) as never;
  });
  return calls;
}

function client(): QueryClient {
  const qc = createQueryClient();
  const def = qc.getDefaultOptions();
  qc.setDefaultOptions({ ...def, queries: { ...def.queries, retry: false } });
  return qc;
}

function run(today: string) {
  const qc = client();
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  return { ...renderHook(() => useHomeDay(today), { wrapper }), qc };
}

function freeze(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(y!, m! - 1, d!, 12));
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("useHomeDay", () => {
  it("puts the weigh-in on top until today has one", async () => {
    freeze(WED);
    mockApi({ weights: () => [weighIn("2026-08-25")] });
    const { result } = run(WED);
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(result.current.top).toBe("weigh-in");
  });

  it("puts the workout on top once weighed in, with its progress", async () => {
    freeze(WED);
    mockApi({ weights: () => [weighIn(WED)], sets: () => [set("Squat"), set("Squat")] });
    const { result } = run(WED);
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(result.current.top).toBe("workout");
    expect(result.current.workout.progress).toEqual({ total: 2, done: 1, sets: 2, cardio: 0, started: true, finished: false });
  });

  it("hands over to food once every exercise has a set", async () => {
    freeze(WED);
    mockApi({ weights: () => [weighIn(WED)], sets: () => [set("Squat"), set("Lunge")] });
    const { result } = run(WED);
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(result.current.top).toBe("food");
  });

  it("skips the workout on a rest day, without asking for a list or sets", async () => {
    freeze(THU);
    const calls = mockApi({ weights: () => [weighIn(THU)] });
    const { result } = run(THU);
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(result.current.top).toBe("food");
    expect(result.current.workout.isRest).toBe(true);
    expect(calls.some((c) => c.startsWith("/api/exercises") || c.startsWith("/api/workouts/session?"))).toBe(false);
  });

  it("never lets weigh-ins that failed to load claim the slot", async () => {
    freeze(WED);
    mockApi({ weights: () => { throw new ApiError(500, "boom"); } });
    const { result } = run(WED);
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(result.current.weight.isError).toBe(true);
    expect(result.current.top).toBe("workout");
  });

  // The slot is a conclusion, so it waits for every source.
  it.each([
    ["the split", "/api/split"],
    ["this week's sessions", "/api/workouts/sessions"],
    ["the weigh-ins", "/api/weight"],
    ["today's food", "/api/nutrition/diary"],
    ["the targets", "/api/nutrition/targets"],
    ["the goals", "/api/goals"],
    ["today's exercise list", "/api/exercises"],
    ["today's sets", "/api/workouts/sets"],
    ["today's cardio", "/api/cardio"],
  ])("stays pending while waiting for %s on a training day", async (_source, path) => {
    freeze(WED);
    mockApi({ weights: () => [weighIn(WED)], pending: path });
    const { result } = run(WED);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(result.current.isPending).toBe(true);
  });

  // The positive complement: with every source answered, the gate opens.
  it("stops pending once every source has answered", async () => {
    freeze(WED);
    mockApi({ weights: () => [weighIn(WED)] });
    const { result } = run(WED);
    await waitFor(() => expect(result.current.isPending).toBe(false));
  });

  // TanStack keeps the data when a refetch fails and still sets isError.
  it("keeps the slot and the sections when a refetch fails with the data in hand", async () => {
    freeze(WED);
    const down = { now: false };
    mockApi({ weights: () => [weighIn("2026-08-25")], down });
    const { result, qc } = run(WED);
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(result.current.top).toBe("weigh-in");

    down.now = true;
    await act(async () => {
      await qc.refetchQueries();
      // Observers hear of it on a later tick; read the hook only after that.
      await new Promise((r) => setTimeout(r, 50));
    });
    // The positive complement: the refetches really did fail, data kept.
    const failed = qc.getQueryCache().getAll().filter((q) => q.state.status === "error");
    expect(failed).toHaveLength(5);
    expect(failed.every((q) => q.state.data !== undefined)).toBe(true);

    expect(result.current.top).toBe("weigh-in");
    expect(result.current.weight.isError).toBe(false);
    expect(result.current.food.isError).toBe(false);
    expect(result.current.workout.isError).toBe(false);
    expect(result.current.workout.progress).not.toBeNull();
  });


  it("counts a cardio-only session as the workout done, and hands the slot to food", async () => {
    freeze(WED);
    mockApi({ weights: () => [weighIn(WED)], cardio: () => [treadmill] });
    const { result } = run(WED);
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(result.current.workout.progress).toMatchObject({ sets: 0, cardio: 1, finished: true });
    expect(result.current.top).toBe("food");
  });

  it("shows a session logged today for another day, under its own name", async () => {
    freeze(WED);
    const calls = mockApi({ weights: () => [weighIn(WED)], sessions: [session(WED, 3, "Push")] });
    const { result } = run(WED);
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(result.current.workout.label).toBe("Push");
    expect(result.current.workout.dayType).toBe(3);
    expect(calls.some((c) => c.startsWith("/api/exercises?day_type=3"))).toBe(true);
  });

  it("shows a session logged on a rest day instead of Rest day", async () => {
    freeze(THU);
    mockApi({ weights: () => [weighIn(THU)], sessions: [session(THU, 2, "Pull")] });
    const { result } = run(THU);
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(result.current.workout).toMatchObject({ isRest: false, label: "Pull" });
    expect(result.current.top).toBe("workout");
  });
});

// useSplit falls back to DEFAULT_SPLIT, so a split that failed with nothing cached named the default's day.
describe("useHomeDay, when the split fails to load", () => {
  it("says the workout couldn't load, and claims no day or target", async () => {
    freeze(WED);
    const calls = mockApi({ weights: () => [weighIn(WED)], split: () => { throw new ApiError(500, "boom"); } });
    const { result } = run(WED);
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(result.current.workout.isError).toBe(true);
    expect(result.current.week.target).toBeNull();
    // Nothing is fetched for the default split's day.
    expect(calls.some((p) => p.startsWith("/api/exercises"))).toBe(false);
  });
});

describe("useHomeDay, with time off this week", () => {
  const off = (start_date: string, end_date: string) => ({ id: "o", user_id: "u1", start_date, end_date, reason: null, created_at: "" });

  it("asks for fewer sessions, and still counts one done on a day off", async () => {
    freeze(WED);
    // Tuesday to Saturday off, Tuesday trained on.
    mockApi({ sessions: [session("2026-08-25", 2, "Pull")], timeOff: [off("2026-08-25", "2026-08-29")] });
    const { result } = run(WED);
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(result.current.week).toMatchObject({ logged: 1, target: 2, planned: [true, true, false, false, false, false, false] });
  });

  it("has no target in a week wholly off", async () => {
    freeze(WED);
    mockApi({ timeOff: [off("2026-08-20", "2026-09-05")] });
    const { result } = run(WED);
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(result.current.week.target).toBeNull();
  });
});

describe("useHomeDay, with no signal on a new day", () => {
  afterEach(() => onlineManager.setOnline(true));

  /** With no signal, and only `saved` in the cache: nothing of today's own. */
  function offline(saved: [string, unknown][]) {
    freeze(WED);
    onlineManager.setOnline(false);
    const qc = client();
    for (const [key, data] of saved) qc.setQueryData([key, "u1"], data);
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
    return renderHook(() => useHomeDay(WED), { wrapper }).result.current;
  }

  it("shows what is saved and marks what only today could tell", () => {
    const home = offline([["split", DEFAULT_SPLIT], ["homeSessions", []], ["weight", [weighIn("2026-08-25")]], ["targets", []], ["goals", []], ["timeOff", []]]);
    expect(home.isPending).toBe(false);
    expect([home.food.isError, home.workout.isError, home.weight.isError, home.week.isError]).toEqual([true, true, false, false]);
    expect(home.weight.summary.latest).toBe(80.6);
  });

  it("claims no weigh-in due and no rest day with nothing saved", () => {
    const home = offline([]);
    expect(home.isPending).toBe(false);
    expect([home.food.isError, home.workout.isError, home.weight.isError, home.week.isError]).toEqual([true, true, true, true]);
    expect(home.top).toBe("food");
  });
});
