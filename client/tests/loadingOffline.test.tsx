import { describe, it, expect, vi, afterEach } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { onlineManager, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useDiary } from "../src/hooks/useDiary";
import { useFoodDays } from "../src/hooks/useFoodDays";
import { useRecents } from "../src/hooks/useFoods";
import { useGoals, useProjections } from "../src/hooks/useGoals";
import { useHabitMonth, useHabits } from "../src/hooks/useHabits";
import { useSessionDetail } from "../src/hooks/useSessionDetail";
import { useSplit } from "../src/hooks/useSplit";
import { useTargets } from "../src/hooks/useTargets";
import { useTrainingGrid } from "../src/hooks/useTrainingGrid";
import { useWeights } from "../src/hooks/useWeights";
import { useWorkoutDay } from "../src/hooks/useWorkoutDay";
import { useWorkoutHistory } from "../src/hooks/useWorkoutHistory";
import { createQueryClient } from "../src/lib/queryClient";
import * as apiModule from "../src/lib/api";

vi.mock("@/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }),
}));

const DAY = "2026-12-26";
type Said = { waiting: boolean; failed: boolean };
const said = (q: { isPending: boolean; isError: boolean }): Said => ({ waiting: q.isPending, failed: q.isError });

/** What each hook says of its loading, whatever it calls it. */
const HOOKS: [string, () => Said][] = [
  ["useDiary", () => said(useDiary(DAY))],
  ["useTargets", () => said(useTargets())],
  ["useWeights", () => said(useWeights())],
  ["useHabits", () => said(useHabits())],
  ["useGoals", () => said(useGoals())],
  ["useProjections", () => said(useProjections(DAY))],
  ["useSessionDetail", () => said(useSessionDetail("s1"))],
  ["useHabitMonth", () => said(useHabitMonth("h1", "2026-12", DAY))],
  ["useRecents", () => { const q = useRecents(); return { waiting: q.isPending, failed: !q.isPending && q.data === undefined }; }],
  ["useFoodDays", () => { const q = useFoodDays("2026-12-20", DAY, DAY); return { waiting: q.isPending, failed: q.failed }; }],
  ["useSplit", () => { const q = useSplit(); return { waiting: q.isPending, failed: q.failed }; }],
  ["useWorkoutDay", () => { const q = useWorkoutDay(1, DAY); return { waiting: q.isPending, failed: q.failed }; }],
  ["useWorkoutHistory", () => { const q = useWorkoutHistory(null); return { waiting: q.isPending, failed: q.failed }; }],
  ["useTrainingGrid", () => { const q = useTrainingGrid(DAY); return { waiting: q.isPending, failed: !q.isPending && q.grid === null }; }],
];

function run(hook: () => Said) {
  const qc = createQueryClient();
  return renderHook(hook, { wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider> });
}

afterEach(() => {
  onlineManager.setOnline(true);
  vi.restoreAllMocks();
});

describe("loading, with nothing saved", () => {
  it.each(HOOKS)("%s has failed, and isn't waiting, with no signal", (_name, hook) => {
    onlineManager.setOnline(false);
    const api = vi.spyOn(apiModule, "api");
    const { result } = run(hook);
    expect(result.current).toEqual({ waiting: false, failed: true });
    expect(api).not.toHaveBeenCalled();
  });

  it.each(HOOKS)("%s is still waiting while an answer is on its way", (_name, hook) => {
    vi.spyOn(apiModule, "api").mockImplementation(() => new Promise(() => {}));
    const { result } = run(hook);
    expect(result.current).toEqual({ waiting: true, failed: false });
  });

  it("fills in by itself when the signal returns", async () => {
    onlineManager.setOnline(false);
    vi.spyOn(apiModule, "api").mockImplementation(async () => [] as never);
    const { result } = run(() => said(useDiary(DAY)));
    expect(result.current.failed).toBe(true);
    act(() => onlineManager.setOnline(true));
    await waitFor(() => expect(result.current).toEqual({ waiting: false, failed: false }));
  });
});
