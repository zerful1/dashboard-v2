import { describe, it, expect, vi, afterEach } from "vitest";
import { createElement, type ReactNode } from "react";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { invalidateNutritionReaders, invalidateSessionReaders } from "../src/hooks/invalidate";
import { useWeights } from "../src/hooks/useWeights";
import * as apiModule from "../src/lib/api";
import { clientPath } from "./clientRoot";

vi.mock("@/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }),
}));

type Write = "session" | "food" | "weigh-in";

/** Every query the app has: the writes that refresh it, or why none of those three does. */
const QUERIES: Record<string, Write[] | string> = {
  workoutDay: ["session"],
  lastTimes: ["session"],
  coaching: ["session"],
  homeSessions: ["session"],
  workoutHistory: ["session"],
  sessionDetail: ["session"],
  lastLoggedDay: ["session"],
  historyDayNames: ["session"],
  workoutStats: ["session"],
  liftProgress: ["session"],
  setCounts: ["session"],
  trainingGrid: ["session"],
  historyExerciseNames: ["session"],
  diary: ["food"],
  recents: ["food"],
  foodDays: ["food"],
  tdeeHint: ["food", "weigh-in"],
  yearDays: ["session", "food"],
  dataSummary: ["session", "food", "weigh-in"],
  insightsReview: ["session", "food", "weigh-in"],
  insightsRecords: ["session", "food", "weigh-in"],
  insightsProjections: ["session", "food", "weigh-in"],
  weight: ["weigh-in"],
  cardio: "only a cardio write changes it",
  exercises: "the split's template, not what was logged",
  exerciseNames: "the template's names, changed by a rename",
  exerciseNotes: "changed by its own write and a rename",
  exerciseMuscles: "changed by its own write and a rename",
  goals: "changed by its own write and a rename",
  habits: "only habit and time off writes change it",
  habitMonth: "only habit and time off writes change it",
  split: "only the split editor changes it",
  targets: "only the targets sheet changes it",
  timeOff: "only its own write changes it",
  profile: "only Settings changes it",
  foodSearch: "the food database, not the diary",
};

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    return e.isDirectory() ? sources(path) : /\.tsx?$/.test(e.name) ? [readFileSync(path, "utf8")] : [];
  });
}

/** The first string of every key written under src: in place, in a `somethingKey` helper, or as `const key`. */
function appKeys() {
  const files = sources(clientPath("src"));
  const mutations = new Set(files.flatMap((f) => [...f.matchAll(/mutationKey: (\w+)/g)].map((m) => m[1])));
  const keys = new Set<string>();
  const helpers = new Set<string>();
  for (const file of files) {
    for (const m of file.matchAll(/queryKey:\s*\[\s*"(\w+)"/g)) keys.add(m[1]!);
    for (const m of file.matchAll(/const (key|\w+Key) = (?:\([^)]*\) =>\s*)?\[\s*"(\w+)"/g)) {
      if (mutations.has(m[1])) continue;
      helpers.add(m[1]!);
      keys.add(m[2]!);
    }
  }
  return { files, keys, helpers };
}

/** The first string of every key that `write` marks stale, with each of the table's keys in the cache. */
async function refreshedBy(write: (qc: QueryClient) => unknown) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  for (const key of Object.keys(QUERIES)) qc.setQueryData([key, "u1"], []);
  const stale = new Set<string>();
  // Heard as it happens, since a query on screen refetches and is no longer stale afterwards.
  qc.getQueryCache().subscribe((e) => {
    if (e.type === "updated" && e.action.type === "invalidate") stale.add(String(e.query.queryKey[0]));
  });
  await write(qc);
  return [...stale].sort();
}

const listed = (write: Write) =>
  Object.entries(QUERIES)
    .filter(([, by]) => Array.isArray(by) && by.includes(write))
    .map(([key]) => key)
    .sort();

afterEach(() => vi.restoreAllMocks());

describe("what each write refreshes", () => {
  it("has a line in the table for every query in the app", () => {
    expect([...appKeys().keys].sort()).toEqual(Object.keys(QUERIES).sort());
  });

  // A key written some other way would be missing from the table without anyone noticing.
  it("can read every query key the app writes", () => {
    const { files, helpers } = appKeys();
    const known = /^(\[\s*("|prefix\])|(key|k|day|prefix)\b|(\w+)\()/;
    const unread = files
      .flatMap((f) => [...f.matchAll(/(?<![.\w])queryKey(?:\s*:\s*|(?=\s*[,}]))([^\n]*)/g)].map((m) => m[1]!))
      .filter((value) => {
        const m = known.exec(value);
        return !m || (m[4] !== undefined && !helpers.has(m[4]));
      });
    expect(unread).toEqual([]);
  });

  it("a session write refreshes what the table says", async () => {
    expect(await refreshedBy(invalidateSessionReaders)).toEqual(listed("session"));
  });

  it("a food write refreshes what the table says", async () => {
    expect(await refreshedBy(invalidateNutritionReaders)).toEqual(listed("food"));
  });

  it("a weigh-in refreshes what the table says", async () => {
    vi.spyOn(apiModule, "api").mockImplementation(async (_path: string, init?: RequestInit) => (init?.method === "POST" ? {} : []) as never);
    const stale = await refreshedBy(async (qc) => {
      const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: qc }, children);
      const { result } = renderHook(() => useWeights(), { wrapper });
      await waitFor(() => expect(result.current.isPending).toBe(false));
      await act(() => result.current.saveWeight.mutateAsync({ date: "2026-09-22", weight_kg: 78 }));
    });
    expect(stale).toEqual(listed("weigh-in"));
  });
});
