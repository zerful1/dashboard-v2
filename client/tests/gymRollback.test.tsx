import { describe, it, expect, vi, afterEach } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useWorkoutDay, workoutDayKey } from "../src/hooks/useWorkoutDay";
import { useCardio } from "../src/hooks/useCardio";
import { exercisesKey, useExercises } from "../src/hooks/useExercises";
import * as apiModule from "../src/lib/api";
import { ApiError } from "../src/lib/api";

vi.mock("@/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }),
}));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));

// A write fails only after the page has moved to another day: the rollback belongs to the day it left.
const A = "2026-08-16";
const B = "2026-08-17";
const aSet = (id: string, session: string) => ({
  id, user_id: "u1", session_id: session, exercise_name: "Squat", set_number: 1, weight_kg: 100, reps: 5, is_bodyweight: false,
});
const DAY_A = { session: { id: "sa" }, sets: [aSet("a1", "sa")], cardio: [{ id: "ca", exercise: "Run" }] };
const DAY_B = { session: { id: "sb" }, sets: [aSet("b1", "sb")], cardio: [{ id: "cb", exercise: "Bike" }] };

/** Writes hang until `fail()`; reads never answer, so only the seeded cache and the rollback move it. */
function setup() {
  let fail = () => {};
  vi.spyOn(apiModule, "api").mockImplementation(async (_path: string, options?: RequestInit) => {
    if ((options?.method ?? "GET") === "GET") return new Promise<never>(() => {});
    return new Promise<never>((_r, reject) => {
      fail = () => reject(new ApiError(500, "boom"));
    });
  });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity }, mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  return { qc, wrapper, fail: () => fail() };
}

afterEach(() => vi.restoreAllMocks());

describe("a failed gym write after the day has changed", () => {
  it.each(["logSet", "deleteSet"] as const)("%s rolls back the day it wrote, not the one on screen", async (which) => {
    const { qc, wrapper, fail } = setup();
    qc.setQueryData(workoutDayKey("u1", 1, A), DAY_A);
    qc.setQueryData(workoutDayKey("u1", 1, B), DAY_B);
    const { result, rerender } = renderHook(({ date }) => useWorkoutDay(1, date), { wrapper, initialProps: { date: A } });

    act(() => {
      if (which === "logSet")
        result.current.logSet.mutate({ exercise_name: "Squat", set_number: 2, weight_kg: 105, reps: 5, is_bodyweight: false });
      else result.current.deleteSet.mutate("a1");
    });
    await waitFor(() => expect(qc.getQueryData(workoutDayKey("u1", 1, A))).not.toEqual(DAY_A));
    rerender({ date: B });
    act(() => fail());

    await waitFor(() => expect(result.current[which].isError).toBe(true));
    expect(qc.getQueryData(workoutDayKey("u1", 1, B))).toEqual(DAY_B);
    expect(qc.getQueryData(workoutDayKey("u1", 1, A))).toEqual(DAY_A);
  });

  // On a signal that stalls both are still on their way when both fail.
  it.each(["logSet", "deleteSet"] as const)("%s, two at once, leaves the day as it was", async (which) => {
    const { qc, wrapper } = setup();
    const fails: (() => void)[] = [];
    vi.mocked(apiModule.api).mockImplementation((_path, options) =>
      new Promise((_done, reject) => (options?.method ?? "GET") !== "GET" && fails.push(() => reject(new ApiError(504, "Something went wrong")))));
    const was = { ...DAY_A, sets: [aSet("a1", "sa"), { ...aSet("a2", "sa"), set_number: 2 }] };
    qc.setQueryData(workoutDayKey("u1", 1, A), was);
    const { result } = renderHook(() => useWorkoutDay(1, A), { wrapper });
    for (const n of [0, 1]) {
      act(() => {
        if (which === "logSet") result.current.logSet.mutate({ exercise_name: "Squat", set_number: 3 + n, weight_kg: 105, reps: 5, is_bodyweight: false });
        else result.current.deleteSet.mutate(was.sets[n]!.id);
      });
      await waitFor(() => expect(fails).toHaveLength(n + 1));
    }
    expect(result.current.sets).toHaveLength(which === "logSet" ? 4 : 0);
    act(() => fails.forEach((fail) => fail()));
    await waitFor(() => expect(qc.isMutating()).toBe(0));
    expect(qc.getQueryData(workoutDayKey("u1", 1, A))).toEqual(was);
  });

  it("deleteCardio rolls back the day it deleted from", async () => {
    const { qc, wrapper, fail } = setup();
    qc.setQueryData(workoutDayKey("u1", 1, A), DAY_A);
    qc.setQueryData(workoutDayKey("u1", 1, B), DAY_B);
    const { result, rerender } = renderHook(({ date }) => useCardio(1, date), { wrapper, initialProps: { date: A } });

    act(() => result.current.deleteCardio.mutate("ca"));
    // The entry alone: the day's sets stay where they are.
    await waitFor(() => expect(qc.getQueryData(workoutDayKey("u1", 1, A))).toEqual({ ...DAY_A, cardio: [] }));
    rerender({ date: B });
    act(() => fail());

    await waitFor(() => expect(result.current.deleteCardio.isError).toBe(true));
    expect(qc.getQueryData(workoutDayKey("u1", 1, B))).toEqual(DAY_B);
    expect(qc.getQueryData(workoutDayKey("u1", 1, A))).toEqual(DAY_A);
  });

  it("deleteExercise rolls back and refetches the day it deleted from", async () => {
    const { qc, wrapper, fail } = setup();
    const a = [{ id: "ea", exercise_name: "Squat" }] as never[];
    const b = [{ id: "eb", exercise_name: "Row" }] as never[];
    qc.setQueryData(exercisesKey("u1", 1), a);
    qc.setQueryData(exercisesKey("u1", 2), b);
    const { result, rerender } = renderHook(({ day }) => useExercises(day), { wrapper, initialProps: { day: 1 } });

    act(() => result.current.deleteExercise.mutate("ea"));
    await waitFor(() => expect(qc.getQueryData(exercisesKey("u1", 1))).toEqual([]));
    rerender({ day: 2 });
    act(() => fail());

    await waitFor(() => expect(result.current.deleteExercise.isError).toBe(true));
    expect(qc.getQueryData(exercisesKey("u1", 2))).toEqual(b);
    expect(qc.getQueryData(exercisesKey("u1", 1))).toEqual(a);
    expect(qc.getQueryState(exercisesKey("u1", 1))?.isInvalidated).toBe(true);
  });
});
