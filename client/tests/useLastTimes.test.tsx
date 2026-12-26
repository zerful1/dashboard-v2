import { describe, it, expect, vi, afterEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { lastTimesQueryOptions, useLastTimes } from "../src/hooks/useLastTimes";
import * as apiModule from "../src/lib/api";

vi.mock("@/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }),
}));

function run(names: string[], before: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  return renderHook(() => useLastTimes(names, before), { wrapper });
}

afterEach(() => vi.restoreAllMocks());

describe("useLastTimes", () => {
  it("asks for every name before the date, each one encoded", async () => {
    const LAST = { "Row & Press": { date: "2026-10-02", sets: [] } };
    const api = vi.spyOn(apiModule, "api").mockResolvedValue(LAST as never);
    const { result } = run(["Squat", "Row & Press"], "2026-10-06");
    await waitFor(() => expect([...result.current.byName]).toEqual(Object.entries(LAST)));
    expect(api).toHaveBeenCalledWith("/api/workouts/last-times?before=2026-10-06&name=Row%20%26%20Press&name=Squat");
  });

  it("asks for nothing with an empty list", async () => {
    const api = vi.spyOn(apiModule, "api").mockResolvedValue({} as never);
    const { result } = run([], "2026-10-06");
    await new Promise((r) => setTimeout(r, 20));
    expect(api).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ byName: new Map(), unknown: false, failed: false });
  });

  // "Not loaded yet" must not read as "never done".
  it("is unknown until last time arrives", async () => {
    let resolve!: (v: unknown) => void;
    vi.spyOn(apiModule, "api").mockReturnValue(new Promise((r) => { resolve = r; }) as never);
    const { result } = run(["Squat"], "2026-10-06");
    expect(result.current).toMatchObject({ unknown: true, failed: false });
    resolve({});
    await waitFor(() => expect(result.current.unknown).toBe(false));
  });

  // Nor "couldn't be loaded": every lift said "No history" with the server down.
  it("is still unknown when it fails, and says that it failed", async () => {
    vi.spyOn(apiModule, "api").mockRejectedValue(new Error("down"));
    const { result } = run(["Squat"], "2026-10-06");
    await waitFor(() => expect(result.current.failed).toBe(true));
    expect(result.current.unknown).toBe(true);
  });

  it("keeps the others' figures while a lift that joined the list is asked about", async () => {
    const SQUAT = { Squat: { date: "2026-10-02", sets: [] } };
    const byName = new Map(Object.entries(SQUAT));
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => (path.includes("Curl") ? new Promise(() => {}) : SQUAT) as never);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
    const { result, rerender } = renderHook(({ names, before }) => useLastTimes(names, before), {
      wrapper,
      initialProps: { names: ["Squat"], before: "2026-10-06" },
    });
    await waitFor(() => expect(result.current).toMatchObject({ byName, unknown: false }));
    rerender({ names: ["Squat", "Curl"], before: "2026-10-06" });
    // Not known yet, or the curl would read as never done.
    expect(result.current).toMatchObject({ byName, unknown: true });
    // Another day's figures are not this day's.
    rerender({ names: ["Squat", "Curl"], before: "2026-10-01" });
    expect(result.current).toMatchObject({ byName: new Map(), unknown: true });
  });

  it("is one cache entry for the same names in any order", () => {
    expect(lastTimesQueryOptions("u1", ["B", "A"], "2026-10-06").queryKey).toEqual(
      lastTimesQueryOptions("u1", ["A", "B"], "2026-10-06").queryKey,
    );
  });
});
