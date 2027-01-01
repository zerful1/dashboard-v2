import { describe, it, expect, vi, afterEach } from "vitest";
import { render, renderHook, screen, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useWeights, weightKey } from "../src/hooks/useWeights";
import { Announcer } from "../src/components/ui/Announcer";
import { INSIGHTS_READERS } from "../src/hooks/invalidate";
import * as apiModule from "../src/lib/api";
import { ApiError } from "../src/lib/api";

vi.mock("@/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }),
}));

const entry = (date: string, kg: number) => ({
  id: `id-${date}`,
  user_id: "u1",
  date,
  weight_kg: kg,
  notes: null,
  created_at: "",
});

function wrapper(client: QueryClient) {
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}

const fresh = () =>
  new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

afterEach(() => vi.restoreAllMocks());

describe("useWeights", () => {
  it("scopes the cache key by user so one account cannot read another's rows", () => {
    expect(weightKey("u1")).not.toEqual(weightKey("u2"));
    expect(weightKey("u1")).toContain("u1");
  });

  it("loads entries", async () => {
    vi.spyOn(apiModule, "api").mockResolvedValue([entry("2026-08-15", 82.1)]);

    const { result } = renderHook(() => useWeights(), { wrapper: wrapper(fresh()) });
    await waitFor(() => expect(result.current.entries).toHaveLength(1));
    expect(result.current.entries[0]!.date).toBe("2026-08-15");
  });

  it("refreshes Insights after saving a weigh-in", async () => {
    // By method and path, per CLAUDE.md: the list refetches after the save.
    vi.spyOn(apiModule, "api").mockImplementation(async (_path: string, init?: RequestInit) =>
      (init?.method === "POST" ? entry("2026-09-22", 78) : []) as never);
    const client = fresh();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const { result } = renderHook(() => useWeights(), { wrapper: wrapper(client) });
    await waitFor(() => expect(result.current.entries).toEqual([]));

    act(() => {
      result.current.saveWeight.mutate({ date: "2026-09-22", weight_kg: 78 });
    });
    await waitFor(() => expect(result.current.saveWeight.isSuccess).toBe(true));
    for (const prefix of INSIGHTS_READERS) {
      expect(invalidate).toHaveBeenCalledWith({ queryKey: [prefix] });
    }
  });

  // Home's box goes as it is logged, and nothing was read out.
  it("has a weigh-in read out once it is saved, and not before", async () => {
    render(<Announcer />);
    let answer!: () => void;
    vi.spyOn(apiModule, "api").mockImplementation(async (_path: string, init?: RequestInit) => {
      if (init?.method !== "POST") return [] as never;
      await new Promise<void>((resolve) => (answer = resolve));
      return entry("2026-09-22", 78.4) as never;
    });
    const { result } = renderHook(() => useWeights(), { wrapper: wrapper(fresh()) });
    await waitFor(() => expect(result.current.isPending).toBe(false));
    act(() => result.current.saveWeight.mutate({ date: "2026-09-22", weight_kg: 78.4 }));
    await waitFor(() => expect(result.current.entries).toHaveLength(1));
    await new Promise((r) => setTimeout(r, 80));
    expect(screen.getByRole("status")).toHaveTextContent("");
    await act(async () => answer());
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Logged 78.4 kg"));
  });

  it("replaces rather than duplicates when saving an existing day", async () => {
    const spy = vi.spyOn(apiModule, "api");
    spy.mockResolvedValueOnce([entry("2026-08-15", 82.1)]); // list
    spy.mockImplementationOnce(() => new Promise(() => {})); // save, stays pending

    const { result } = renderHook(() => useWeights(), { wrapper: wrapper(fresh()) });
    await waitFor(() => expect(result.current.entries).toHaveLength(1));

    act(() => {
      result.current.saveWeight.mutate({ date: "2026-08-15", weight_kg: 81.4 });
    });

    // POST upserts on (user_id, date): one row with the new value; appending would show two rows for one day.
    await waitFor(() => {
      expect(result.current.entries).toHaveLength(1);
      expect(result.current.entries[0]!.weight_kg).toBe(81.4);
    });
  });

  // Home's box has only a weight in it, and what it sends must not empty a note.
  it("keeps the day's note when only a weight is saved", async () => {
    vi.spyOn(apiModule, "api").mockImplementation(async (_path: string, init?: RequestInit) => {
      if (init?.method === "POST") return new Promise(() => {}) as never;
      return [{ ...entry("2026-08-15", 82.1), notes: "after a run" }] as never;
    });
    const { result } = renderHook(() => useWeights(), { wrapper: wrapper(fresh()) });
    await waitFor(() => expect(result.current.entries).toHaveLength(1));
    act(() => result.current.saveWeight.mutate({ date: "2026-08-15", weight_kg: 81.4 }));
    await waitFor(() => expect(result.current.entries[0]).toMatchObject({ weight_kg: 81.4, notes: "after a run" }));
    act(() => result.current.saveWeight.mutate({ date: "2026-08-15", weight_kg: 81.4, notes: null }));
    await waitFor(() => expect(result.current.entries[0]!.notes).toBeNull());
  });

  it("rolls back the optimistic write when the save fails", async () => {
    const spy = vi.spyOn(apiModule, "api");
    spy.mockResolvedValueOnce([entry("2026-08-15", 82.1)]);
    spy.mockRejectedValueOnce(new ApiError(500, "boom"));
    spy.mockResolvedValue([entry("2026-08-15", 82.1)]); // refetch on settle

    const { result } = renderHook(() => useWeights(), { wrapper: wrapper(fresh()) });
    await waitFor(() => expect(result.current.entries).toHaveLength(1));

    act(() => {
      result.current.saveWeight.mutate({ date: "2026-08-15", weight_kg: 99 });
    });

    await waitFor(() => expect(result.current.entries[0]!.weight_kg).toBe(82.1));
  });

  it("removes optimistically and restores on failure", async () => {
    const spy = vi.spyOn(apiModule, "api");
    spy.mockResolvedValueOnce([entry("2026-08-15", 82.1), entry("2026-08-14", 82.4)]);
    spy.mockRejectedValueOnce(new ApiError(500, "boom"));
    spy.mockResolvedValue([entry("2026-08-15", 82.1), entry("2026-08-14", 82.4)]);

    const { result } = renderHook(() => useWeights(), { wrapper: wrapper(fresh()) });
    await waitFor(() => expect(result.current.entries).toHaveLength(2));

    act(() => {
      result.current.deleteWeight.mutate("id-2026-08-15");
    });
    await waitFor(() => expect(result.current.entries).toHaveLength(2));
  });

  it("keeps dates as strings, never Date objects", async () => {
    vi.spyOn(apiModule, "api").mockResolvedValue([entry("2025-09-26", 84)]);

    const { result } = renderHook(() => useWeights(), { wrapper: wrapper(fresh()) });
    await waitFor(() => expect(result.current.entries).toHaveLength(1));

    // 26 September is in BST and the earliest migrated date: a Date round trip would render it as the 25th.
    expect(result.current.entries[0]!.date).toBe("2025-09-26");
    expect(typeof result.current.entries[0]!.date).toBe("string");
  });

  // A weigh-in moves the adaptive estimate, but the hint kept the old one.
  it("refreshes the TDEE estimate after a weigh-in", async () => {
    vi.spyOn(apiModule, "api").mockImplementation(async (_path: string, init?: RequestInit) =>
      (init?.method === "POST" ? entry("2026-09-22", 78) : []) as never);
    const client = fresh();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const { result } = renderHook(() => useWeights(), { wrapper: wrapper(client) });
    await waitFor(() => expect(result.current.entries).toEqual([]));
    act(() => {
      result.current.saveWeight.mutate({ date: "2026-09-22", weight_kg: 78 });
    });
    await waitFor(() => expect(result.current.saveWeight.isSuccess).toBe(true));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["tdeeHint"] });
  });
});
