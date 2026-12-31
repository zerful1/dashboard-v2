import { describe, it, expect, vi, afterEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { Exercise } from "@dashboard/shared";
import { useExercises } from "../src/hooks/useExercises";
import { createQueryClient } from "../src/lib/queryClient";
import * as apiModule from "../src/lib/api";

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), dismiss: vi.fn() }) }));
vi.mock("@/auth/AuthProvider", () => ({ useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }) }));

afterEach(() => vi.restoreAllMocks());

const squat: Exercise = { id: "e1", user_id: "u1", day_type: 1, exercise_name: "Squat", sort_order: 1 };

describe("useExercises", () => {
  // Rename offers the names on every day: one just added wasn't there, and one just deleted still was.
  it.each([
    ["adding", (e: ReturnType<typeof useExercises>) => e.addExercise.mutateAsync("Lunge")],
    ["deleting", (e: ReturnType<typeof useExercises>) => e.deleteExercise.mutateAsync("e1")],
  ])("reads the names of every day again after %s one", async (_what, write) => {
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
      if (path.startsWith("/api/exercises")) return [squat] as never;
      throw new Error(`unexpected ${path}`);
    });
    const qc = createQueryClient();
    const names = ["exerciseNames", "u1"];
    qc.setQueryData(names, [squat]);
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
    const { result } = renderHook(() => useExercises(1), { wrapper });
    await waitFor(() => expect(result.current.exercises).toHaveLength(1));
    expect(qc.getQueryState(names)!.isInvalidated).toBe(false);
    await act(async () => void (await write(result.current)));
    expect(qc.getQueryState(names)!.isInvalidated).toBe(true);
  });
});
