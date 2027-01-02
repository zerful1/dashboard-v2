import { describe, it, expect, vi, afterEach } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider, onlineManager } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useDiary, diaryKey } from "../src/hooks/useDiary";
import { NUTRITION_READERS } from "../src/hooks/invalidate";
import * as apiModule from "../src/lib/api";
import { ApiError } from "../src/lib/api";
import { createQueryClient } from "../src/lib/queryClient";
import type { DiaryEntryInput, FoodLogEntry } from "@dashboard/shared";
import { toast } from "sonner";

vi.mock("@/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }),
}));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));

const saved: FoodLogEntry = {
  id: "e1", user_id: "u1", date: "2026-09-21", logged_at: "2026-09-21T08:00:00.000Z", food_item_id: null,
  name: "Oats", quantity: 80, unit: "g", calories: 304, protein_g: 10.4, fat_g: 5.6, carbs_g: 52,
  fibre_g: 7.2, sugar_g: null, sat_fat_g: null, salt_g: null,
};
const input: DiaryEntryInput = {
  date: "2026-09-21", name: "Banana", quantity: 1, unit: "serving", calories: 105, protein_g: 1.3, fat_g: 0.4, carbs_g: 27,
  fibre_g: 3.1, sugar_g: 14, sat_fat_g: null, salt_g: null,
};

/** By path and method, longest prefix first - never by call order. */
function mockApi(routes: [string, (init?: RequestInit) => unknown][]) {
  vi.spyOn(apiModule, "api").mockImplementation(async (path: string, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${path}`;
    const hit = routes.find(([p]) => key.startsWith(p));
    if (!hit) throw new Error(`unexpected ${key}`);
    return hit[1](init) as never;
  });
}

const fresh = () => new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
/** The app's own client, for rules that live in its defaults, without retry delays. */
const real = () => {
  const client = createQueryClient();
  client.setDefaultOptions({ queries: { retry: false }, mutations: { ...client.getDefaultOptions().mutations, retry: false } });
  return client;
};
const wrapper = (client: QueryClient) => ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);

afterEach(() => {
  vi.restoreAllMocks();
  onlineManager.setOnline(true);
});

describe("useDiary", () => {
  it("scopes the cache key by user and date", () => {
    expect(diaryKey("u1", "2026-09-21")).not.toEqual(diaryKey("u2", "2026-09-21"));
    expect(diaryKey("u1", "2026-09-21")).not.toEqual(diaryKey("u1", "2026-09-22"));
  });

  it("shows an added entry at once, before the server answers", async () => {
    mockApi([
      ["POST /api/nutrition/diary", () => new Promise(() => {})],
      ["GET /api/nutrition/diary", () => [saved]],
    ]);
    const { result } = renderHook(() => useDiary("2026-09-21"), { wrapper: wrapper(fresh()) });
    await waitFor(() => expect(result.current.entries).toHaveLength(1));

    act(() => result.current.addEntry.mutate(input));
    await waitFor(() => expect(result.current.entries.map((e) => e.name)).toEqual(["Oats", "Banana"]));
  });

  it("rolls the optimistic entry back when the save fails", async () => {
    mockApi([
      ["POST /api/nutrition/diary", () => Promise.reject(new ApiError(500, "boom"))],
      ["GET /api/nutrition/diary", () => [saved]],
    ]);
    const { result } = renderHook(() => useDiary("2026-09-21"), { wrapper: wrapper(fresh()) });
    await waitFor(() => expect(result.current.entries).toHaveLength(1));

    act(() => result.current.addEntry.mutate(input));
    await waitFor(() => expect(result.current.addEntry.isError).toBe(true));
    expect(result.current.entries.map((e) => e.name)).toEqual(["Oats"]);
  });

  // Writes are not queued offline: TanStack's default PAUSES a mutation while offline.
  it("fails an add made offline instead of queueing it", async () => {
    mockApi([
      ["POST /api/nutrition/diary", () => Promise.reject(new TypeError("Failed to fetch"))],
      ["GET /api/nutrition/diary", () => [saved]],
    ]);
    const { result } = renderHook(() => useDiary("2026-09-21"), { wrapper: wrapper(real()) });
    await waitFor(() => expect(result.current.entries).toHaveLength(1));

    onlineManager.setOnline(false);
    act(() => result.current.addEntry.mutate(input));
    await waitFor(() => expect(result.current.addEntry.isError).toBe(true));
    expect(result.current.addEntry.isPaused).toBe(false);
    expect(result.current.entries.map((e) => e.name)).toEqual(["Oats"]);
  });

  // Twelve foods landed at once, and taking them out again was 24 taps.
  it("offers to take a copied day back, and sends the rows it made", async () => {
    vi.mocked(toast).mockClear();
    const sent: unknown[] = [];
    mockApi([
      ["POST /api/nutrition/diary/undo-copy", (init) => void sent.push(JSON.parse(String(init!.body)))],
      ["POST /api/nutrition/diary/copy", () => [{ ...saved, id: "c1" }, { ...saved, id: "c2" }]],
      ["GET /api/nutrition/diary", () => []],
    ]);
    const { result } = renderHook(() => useDiary("2026-09-22"), { wrapper: wrapper(fresh()) });
    act(() => result.current.copyDay.mutate({ from: "2026-09-21", to: "2026-09-22" }));
    await waitFor(() => expect(toast).toHaveBeenCalledTimes(1));
    const [words, options] = vi.mocked(toast).mock.calls[0]! as unknown as [string, { action: { label: string; onClick: () => void } }];
    expect([words, options.action.label]).toEqual(["2 foods copied", "Undo"]);
    act(() => options.action.onClick());
    await waitFor(() => expect(sent).toEqual([{ ids: ["c1", "c2"] }]));
  });

  // A whole day of food was there twice when only the answer to the first had been lost.
  it("sends a food or a copied day under the same id after a failure, but not a later one", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const sent: string[] = [];
    let fails = 0;
    const answer = (init?: RequestInit) => {
      sent.push(JSON.parse(String(init!.body)).id);
      if (fails-- > 0) throw new TypeError("Failed to fetch");
      return [];
    };
    mockApi([["POST ", answer], ["GET /api/nutrition/diary", () => []]]);
    const { result } = renderHook(() => useDiary("2026-09-22"), { wrapper: wrapper(fresh()) });
    for (const write of [() => result.current.addEntry.mutateAsync(input), () => result.current.copyDay.mutateAsync({ from: "2026-09-21", to: "2026-09-22" })]) {
      sent.length = 0;
      fails = 2;
      await act(async () => void (await write().catch(() => {})));
      await act(async () => void (await write().catch(() => {})));
      // Three minutes on, it is another of the same: a second coffee.
      vi.setSystemTime(Date.now() + 3 * 60 * 1000);
      await act(async () => void (await write().catch(() => {})));
      expect(sent[0]).toBeTruthy();
      expect(sent[1]).toBe(sent[0]);
      expect(sent[2]).not.toBe(sent[0]);
    }
    vi.useRealTimers();
  });

  it("says nothing of a copy that found nothing", async () => {
    vi.mocked(toast).mockClear();
    mockApi([
      ["POST /api/nutrition/diary/copy", () => []],
      ["GET /api/nutrition/diary", () => []],
    ]);
    const { result } = renderHook(() => useDiary("2026-09-22"), { wrapper: wrapper(fresh()) });
    act(() => result.current.copyDay.mutate({ from: "2026-09-21", to: "2026-09-22" }));
    await waitFor(() => expect(result.current.copyDay.isSuccess).toBe(true));
    expect(toast).not.toHaveBeenCalled();
  });

  it("refreshes every nutrition reader after a write", async () => {
    mockApi([
      ["POST /api/nutrition/diary/copy", () => []],
      ["GET /api/nutrition/diary", () => []],
    ]);
    const client = fresh();
    const spy = vi.spyOn(client, "invalidateQueries");
    const { result } = renderHook(() => useDiary("2026-09-22"), { wrapper: wrapper(client) });

    act(() => result.current.copyDay.mutate({ from: "2026-09-21", to: "2026-09-22" }));
    await waitFor(() => expect(result.current.copyDay.isSuccess).toBe(true));
    for (const prefix of NUTRITION_READERS) {
      expect(spy).toHaveBeenCalledWith({ queryKey: [prefix] });
    }
  });

  // #17: rescale and remove rolled back into whichever day was showing.
  for (const op of ["rescale", "remove"] as const) {
    it(`rolls a failed ${op} back into the day it came from, after the day changes`, async () => {
      let fail!: () => void;
      mockApi([
        ["GET /api/nutrition/diary?date=2026-09-21", () => [saved]],
        ["GET /api/nutrition/diary?date=2026-09-22", () => []],
        [op === "rescale" ? "PATCH /api/nutrition/diary/" : "DELETE /api/nutrition/diary/",
          () => new Promise((_, reject) => (fail = () => reject(new ApiError(500, "boom"))))],
      ]);
      const client = fresh();
      const { result, rerender } = renderHook(({ date }) => useDiary(date), {
        wrapper: wrapper(client), initialProps: { date: "2026-09-21" },
      });
      await waitFor(() => expect(result.current.entries).toHaveLength(1));
      act(() => {
        if (op === "rescale") result.current.updateEntry.mutate({ id: "e1", quantity: 160 });
        else result.current.removeEntry.mutate("e1");
      });
      rerender({ date: "2026-09-22" });
      await waitFor(() => expect(result.current.entries).toEqual([]));
      await act(async () => fail());
      await waitFor(() => expect(client.getQueryData(diaryKey("u1", "2026-09-21"))).toEqual([saved]));
      expect(client.getQueryData(diaryKey("u1", "2026-09-22"))).toEqual([]);
    });
  }
});

/** Writes the test answers one at a time, by the food's name for an add and by method for the rest. */
function heldWrites(diary: () => FoodLogEntry[] | Promise<FoodLogEntry[]>) {
  const held = new Map<string, { ok: () => void; fail: () => void }>();
  let reads = 0;
  vi.spyOn(apiModule, "api").mockImplementation(async (path: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    if (method === "GET" && path.startsWith("/api/nutrition/diary?")) {
      reads++;
      return (await diary()) as never;
    }
    const name = method === "POST" ? (JSON.parse(String(init!.body)) as { name: string }).name : method;
    return new Promise((resolve, reject) => {
      held.set(name, { ok: () => resolve({} as never), fail: () => reject(new ApiError(500, "boom")) });
    }) as never;
  });
  return { held, reads: () => reads };
}

describe("useDiary, writes that overlap", () => {
  const DAY = "2026-09-21";
  const names = (r: { current: ReturnType<typeof useDiary> }) => r.current.entries.map((e) => e.name);
  async function setup(diary: () => FoodLogEntry[] | Promise<FoodLogEntry[]> = () => [saved]) {
    const { held, reads } = heldWrites(diary);
    const client = fresh();
    const { result } = renderHook(() => useDiary(DAY), { wrapper: wrapper(client) });
    return { held, reads, client, result };
  }
  const ready = (r: { current: ReturnType<typeof useDiary> }) => waitFor(() => expect(names(r)).toEqual(["Oats"]));

  it("keeps a later add when an earlier one fails", async () => {
    const { held, result } = await setup();
    await ready(result);
    act(() => {
      result.current.addEntry.mutate(input);
      result.current.addEntry.mutate({ ...input, name: "Eggs" });
    });
    await waitFor(() => expect(held.size).toBe(2));
    expect(names(result)).toEqual(["Oats", "Banana", "Eggs"]);
    await act(async () => held.get("Banana")!.fail());
    await waitFor(() => expect(names(result)).toEqual(["Oats", "Eggs"]));
  });

  it("gives rows added in the same millisecond their own ids", async () => {
    vi.spyOn(Date, "now").mockReturnValue(1_700_000_000_000);
    const { held, result } = await setup();
    await ready(result);
    act(() => {
      result.current.addEntry.mutate(input);
      result.current.addEntry.mutate(input);
    });
    await waitFor(() => expect(held.size).toBe(1));
    await waitFor(() => expect(result.current.entries).toHaveLength(3));
    expect(new Set(result.current.entries.map((e) => e.id)).size).toBe(3);
  });

  // A refetch after the first would answer without the second, and its row would vanish until it saved.
  it("refetches only when the last add settles", async () => {
    const { held, reads, result } = await setup();
    await ready(result);
    act(() => {
      result.current.addEntry.mutate(input);
      result.current.addEntry.mutate({ ...input, name: "Eggs" });
    });
    await waitFor(() => expect(held.size).toBe(2));
    await act(async () => held.get("Banana")!.ok());
    await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
    expect(reads()).toBe(1);
    expect(names(result)).toEqual(["Oats", "Banana", "Eggs"]);
    await act(async () => held.get("Eggs")!.ok());
    await waitFor(() => expect(reads()).toBe(2));
  });

  it("keeps an add made since when an edit or a delete fails", async () => {
    for (const op of ["PATCH", "DELETE"] as const) {
      const { held, client, result } = await setup();
      await ready(result);
      act(() => {
        if (op === "PATCH") result.current.updateEntry.mutate({ id: "e1", quantity: 160 });
        else result.current.removeEntry.mutate("e1");
      });
      await waitFor(() => expect(held.has(op)).toBe(true));
      act(() => result.current.addEntry.mutate(input));
      await waitFor(() => expect(held.has("Banana")).toBe(true));
      await act(async () => held.get(op)!.fail());
      await waitFor(() => expect(names(result), op).toEqual(["Oats", "Banana"]));
      expect(result.current.entries[0]).toEqual(saved);
      client.clear();
    }
  });

  // Coming back to the app refetches, and the server still has a row whose delete hasn't landed.
  it("shows a row once when its delete fails after a refetch brought it back", async () => {
    const { held, reads, client, result } = await setup();
    await ready(result);
    act(() => result.current.removeEntry.mutate("e1"));
    await waitFor(() => expect(held.has("DELETE")).toBe(true));
    await act(async () => void (await client.refetchQueries({ queryKey: diaryKey("u1", DAY) })));
    await waitFor(() => expect(names(result)).toEqual(["Oats"]));
    // Held open by another write, so no refetch tidies up after the rollback.
    act(() => result.current.addEntry.mutate(input));
    await waitFor(() => expect(held.has("Banana")).toBe(true));
    await act(async () => held.get("DELETE")!.fail());
    await waitFor(() => expect(result.current.removeEntry.isError).toBe(true));
    expect(names(result)).toEqual(["Oats", "Banana"]);
    expect(reads()).toBe(2);
  });

  // The day's first read can be older than the add, and invalidating doesn't replace a read with no data yet.
  it("shows an add made while the day was still loading", async () => {
    const answers: ((rows: FoodLogEntry[]) => void)[] = [];
    const { held, result } = await setup(() => new Promise((resolve) => answers.push(resolve)));
    await waitFor(() => expect(answers).toHaveLength(1));
    act(() => result.current.addEntry.mutate(input));
    await waitFor(() => expect(held.size).toBe(1));
    await act(async () => held.get("Banana")!.ok());
    await waitFor(() => expect(answers).toHaveLength(2));
    await act(async () => {
      answers[0]!([]);
      answers[1]!([{ ...saved, name: "Banana" }]);
    });
    await waitFor(() => expect(names(result)).toEqual(["Banana"]));
  });

  // One row on a day not yet read would pass for the whole day.
  it("leaves a day that hasn't loaded alone, whether the add saves or fails", async () => {
    const { held, client, result } = await setup(() => new Promise(() => {}));
    act(() => result.current.addEntry.mutate(input));
    await waitFor(() => expect(held.size).toBe(1));
    expect(client.getQueryData(diaryKey("u1", DAY))).toBeUndefined();
    await act(async () => held.get("Banana")!.fail());
    await waitFor(() => expect(result.current.addEntry.isError).toBe(true));
    expect(client.getQueryData(diaryKey("u1", DAY))).toBeUndefined();
    expect(result.current.isPending).toBe(true);
  });
});

describe("useDiary, editing the time", () => {
  const eggs = { ...saved, id: "e2", name: "Eggs", logged_at: "2026-09-21T09:00:00.000Z" };

  it("re-sorts the day at once, and leaves the nutrients alone", async () => {
    const { held } = heldWrites(() => [saved, eggs]);
    const { result } = renderHook(() => useDiary("2026-09-21"), { wrapper: wrapper(fresh()) });
    await waitFor(() => expect(result.current.entries).toHaveLength(2));
    act(() => result.current.updateEntry.mutate({ id: "e1", logged_at: "2026-09-21T12:00:00.000Z" }));
    await waitFor(() => expect(result.current.entries.map((e) => e.name)).toEqual(["Eggs", "Oats"]));
    expect(result.current.entries[1]).toEqual({ ...saved, logged_at: "2026-09-21T12:00:00.000Z" });
    await waitFor(() => expect(held.has("PATCH")).toBe(true));
    await act(async () => held.get("PATCH")!.fail());
    await waitFor(() => expect(result.current.entries).toEqual([saved, eggs]));
  });
});
