import { describe, it, expect, vi, afterEach } from "vitest";
import { act, render } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { DEFAULT_SPLIT } from "@dashboard/shared";
import { DataAhead } from "../src/layout/DataAhead";
import { createQueryClient } from "../src/lib/queryClient";
import * as apiModule from "../src/lib/api";

vi.mock("@/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }),
}));

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** What the app has asked for once it has been open a while on Home, on Wednesday 12 Aug 2026. */
async function asked(qc = createQueryClient(), { day = 12, answers = {} as Record<string, unknown> } = {}): Promise<string[]> {
  vi.useFakeTimers({ now: new Date(2026, 7, day, 12) });
  const paths: string[] = [];
  vi.spyOn(apiModule, "api").mockImplementation((path: string) => {
    paths.push(path);
    const [, answer] = Object.entries({ "/api/split": DEFAULT_SPLIT, ...answers }).find(([p]) => path.startsWith(p)) ?? [];
    return (answer === undefined ? new Promise(() => {}) : Promise.resolve(answer)) as never;
  });
  render(
    <QueryClientProvider client={qc}>
      <DataAhead />
    </QueryClientProvider>,
  );
  expect(paths).toEqual([]);
  await act(() => vi.advanceTimersByTimeAsync(2000));
  // What an answer leads to is asked for once React has drawn it, which waits for the end of an act.
  for (let i = 0; i < 2; i++) await act(() => vi.advanceTimersByTimeAsync(50));
  return paths;
}

// Not asked for, a page has nothing saved until it is opened: with no signal, History and the map said they couldn't load.
describe("DataAhead", () => {
  it("asks for what every page and tab shows first", async () => {
    const paths = await asked();
    expect(paths).toEqual(
      expect.arrayContaining([
        "/api/weight",
        "/api/split",
        "/api/nutrition/targets",
        "/api/nutrition/days?from=2026-08-06&to=2026-08-12",
        "/api/habits?today=2026-08-12",
        "/api/insights/records",
        "/api/workouts/set-counts?since=2026-05-21",
        "/api/exercises/muscles",
        // History: the grid, the list and the names over it.
        "/api/workouts/sessions?limit=100&since=2026-05-21",
        "/api/workouts/sessions?limit=20&offset=0",
        "/api/workouts/day-names",
        // The year's map.
        "/api/year?from=2025-01-01&to=2026-08-12",
      ]),
    );
  });

  // Home shows no workout then, so its exercises were never asked for, and Gym couldn't open with no signal.
  it("asks for the day Gym opens on, also on a rest day", async () => {
    const legs = { id: "s1", user_id: "u1", date: "2026-08-12", day_type: 1, day_name: "Legs", notes: null, created_at: "2026-08-12T17:00:00.000Z" };
    const squat = { id: "e1", user_id: "u1", day_type: 1, exercise_name: "Squat", sort_order: 1 };
    const paths = await asked(createQueryClient(), { day: 13, answers: { "/api/workouts/sessions": [legs], "/api/exercises?day_type=1": [squat] } });
    expect(paths).toEqual(
      expect.arrayContaining([
        "/api/exercises?day_type=1",
        "/api/workouts/session?date=2026-08-13&day_type=1",
        "/api/workouts/last-times?before=2026-08-13&name=Squat",
      ]),
    );
  });

  // CLAUDE.md, ownership scoping: a key that names nobody is anybody's.
  it("keeps every answer under the user's own id", async () => {
    const qc = createQueryClient();
    await asked(qc);
    const keys = qc.getQueryCache().getAll().map((q) => q.queryKey);
    expect(keys.length).toBeGreaterThan(20);
    expect(keys.filter((k) => k[1] !== "u1")).toEqual([]);
  });
});
