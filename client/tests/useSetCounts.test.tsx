import { describe, it, expect, vi, afterEach } from "vitest";
import { render, renderHook, waitFor } from "@testing-library/react";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { SetCounts } from "@dashboard/shared";
import { toast } from "sonner";
import { useSetCounts } from "../src/hooks/useSetCounts";
import { DataAhead } from "../src/layout/DataAhead";
import { createQueryClient } from "../src/lib/queryClient";
import * as apiModule from "../src/lib/api";
import { ApiError } from "../src/lib/api";

const auth = vi.hoisted(() => ({ id: "u1" }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/auth/AuthProvider", () => ({ useAuth: () => ({ user: { id: auth.id, email: "a@b.com" }, loading: false }) }));

const counts = (date: string): SetCounts => ({ first: date, days: [{ date, exercise_name: "Hack Squat", sets: 3 }] });

/** By path. Records each address asked for. */
function mockApi(answer: () => Promise<SetCounts>) {
  const asked: string[] = [];
  vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
    if (!path.startsWith("/api/workouts/set-counts")) throw new Error(`unmocked path: ${path}`);
    asked.push(path);
    return (await answer()) as never;
  });
  return asked;
}

function show(qc: QueryClient, today: string) {
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  return renderHook(({ day }) => useSetCounts(day), { wrapper, initialProps: { day: today } });
}

afterEach(() => {
  auth.id = "u1";
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("useSetCounts", () => {
  it("asks for the 84 days ending today", async () => {
    const asked = mockApi(async () => counts("2026-12-20"));
    const { result } = show(createQueryClient(), "2026-12-24");
    await waitFor(() => expect(result.current.counts).toEqual(counts("2026-12-20")));
    expect(asked).toEqual(["/api/workouts/set-counts?since=2026-10-02"]);
  });

  it("is asked for ahead of the page", async () => {
    const asked: string[] = [];
    vi.spyOn(apiModule, "api").mockImplementation((path: string) => {
      asked.push(path);
      return new Promise<never>(() => {});
    });
    render(<QueryClientProvider client={createQueryClient()}><DataAhead /></QueryClientProvider>);
    await waitFor(() => expect(asked.some((p) => p.startsWith("/api/workouts/set-counts?since="))).toBe(true), { timeout: 4000 });
  });

  it("shows yesterday's answer while today's loads", async () => {
    mockApi(() => new Promise(() => {}));
    const qc = createQueryClient();
    qc.setQueryData(["setCounts", "u1", "2026-12-23"], counts("2026-12-23"));
    const { result } = show(qc, "2026-12-24");
    expect(result.current.counts).toEqual(counts("2026-12-23"));
    expect(result.current.isPending).toBe(false);
  });

  it("keeps yesterday's answer on screen when the day turns and today's fails, without a toast", async () => {
    let down = false;
    mockApi(async () => {
      if (down) throw new ApiError(400, "down");
      return counts("2026-12-23");
    });
    const { result, rerender } = show(createQueryClient(), "2026-12-23");
    await waitFor(() => expect(result.current.counts).toBeDefined());
    down = true;
    rerender({ day: "2026-12-24" });
    expect(result.current.counts).toEqual(counts("2026-12-23"));
    await waitFor(() => expect(result.current.isError).toBe(true), { timeout: 4000 });
    // A placeholder is gone once the fetch has failed.
    expect(result.current.counts).toEqual(counts("2026-12-23"));
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("never shows one user's cached answer to another", () => {
    mockApi(() => new Promise(() => {}));
    const qc = createQueryClient();
    qc.setQueryData(["setCounts", "u1", "2026-12-23"], counts("2026-12-23"));
    qc.setQueryData(["setCounts", "u1", "2026-12-24"], counts("2026-12-24"));
    auth.id = "u2";
    const { result } = show(qc, "2026-12-24");
    expect(result.current.counts).toBeUndefined();
    expect(result.current.isPending).toBe(true);
  });
});
