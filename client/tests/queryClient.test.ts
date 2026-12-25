import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { MutationObserver, QueryObserver, onlineManager } from "@tanstack/react-query";
import { toast } from "sonner";
import { createQueryClient } from "../src/lib/queryClient";
import { ApiError } from "../src/lib/api";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

beforeEach(() => vi.mocked(toast.error).mockClear());

async function failWith(options: { onError?: () => void; meta?: Record<string, unknown> }): Promise<void> {
  const observer = new MutationObserver(createQueryClient(), {
    mutationFn: () => Promise.reject(new ApiError(500, "Could not save")),
    retry: false,
    ...options,
  });
  await observer.mutate(undefined).catch(() => {});
}

describe("mutation failures", () => {
  // Per-hook handlers roll back only and the global handler owns the message.
  it("toasts once even when the mutation rolls back in its own onError", async () => {
    const rollback = vi.fn();
    await failWith({ onError: rollback });
    expect(rollback).toHaveBeenCalledTimes(1);
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(toast.error).toHaveBeenCalledWith("Could not save");
  });

  // The complement: moving the handler must not double up where there is no hook-level onError at all.
  it("toasts once, not twice, when the mutation has no onError of its own", async () => {
    await failWith({});
    expect(toast.error).toHaveBeenCalledTimes(1);
  });

  // CLAUDE.md, as for queries: a screen that shows its own failure opts out.
  it("stays quiet for a write whose screen shows its own failure", async () => {
    await failWith({ meta: { errorToast: false } });
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe("a save after the session ended elsewhere", () => {
  const toastFor = async (err: ApiError) => {
    const observer = new MutationObserver(createQueryClient(), { mutationFn: () => Promise.reject(err), retry: false });
    await observer.mutate(undefined).catch(() => {});
    return vi.mocked(toast.error).mock.calls.at(-1)![0];
  };

  it("says it is signed out and nothing was saved", async () => {
    expect(await toastFor(new ApiError(401, "Not authenticated", "unauthorized"))).toBe("You're signed out — not saved");
  });

  // The same status and code, but the session still stands.
  it.each(["Current password is incorrect", "Password is incorrect", "Invalid email or password"])("leaves '%s' as it is", async (words) => {
    expect(await toastFor(new ApiError(401, words, "unauthorized"))).toBe(words);
  });
});

describe("writes made offline", () => {
  afterEach(() => onlineManager.setOnline(true));

  // Writes are not queued offline: TanStack's default PAUSES a write and replays it on reconnect.
  it("fail with a toast instead of waiting for the signal", async () => {
    onlineManager.setOnline(false);
    const observer = new MutationObserver(createQueryClient(), {
      mutationFn: () => Promise.reject(new TypeError("Failed to fetch")),
      retry: false,
    });
    void observer.mutate(undefined).catch(() => {});
    await vi.waitFor(() => expect(observer.getCurrentResult().isError).toBe(true));
    expect(observer.getCurrentResult().isPaused).toBe(false);
    expect(toast.error).toHaveBeenCalledTimes(1);
  });

  // "Something went wrong" read as an unexplained fault beside a banner that already said changes won't save.
  it("say the device is offline", async () => {
    onlineManager.setOnline(false);
    const observer = new MutationObserver(createQueryClient(), {
      mutationFn: () => Promise.reject(new TypeError("Failed to fetch")),
      retry: false,
    });
    await observer.mutate(undefined).catch(() => {});
    expect(toast.error).toHaveBeenCalledWith("You're offline — not saved");
  });

  // onlineManager changes only on online/offline events.
  it("say the device is offline when the app was opened with no signal", async () => {
    const onLine = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    try {
      const observer = new MutationObserver(createQueryClient(), {
        mutationFn: () => Promise.reject(new TypeError("Failed to fetch")),
        retry: false,
      });
      await observer.mutate(undefined).catch(() => {});
      expect(toast.error).toHaveBeenCalledWith("You're offline — not saved");
    } finally {
      onLine.mockRestore();
    }
  });

  // A write that gave up after 15 s says so; not "not saved".
  it("say a timed-out write may not have saved", async () => {
    const observer = new MutationObserver(createQueryClient(), {
      mutationFn: () => Promise.reject(new ApiError(0, "Timed out", "timeout")),
      retry: false,
    });
    await observer.mutate(undefined).catch(() => {});
    expect(toast.error).toHaveBeenCalledWith("Timed out — may not have saved");
  });

  it("keep the general message for a network failure while online", async () => {
    const observer = new MutationObserver(createQueryClient(), {
      mutationFn: () => Promise.reject(new TypeError("Failed to fetch")),
      retry: false,
    });
    await observer.mutate(undefined).catch(() => {});
    expect(toast.error).toHaveBeenCalledWith("Something went wrong");
  });
});

// onlineManager starts online and changes only on events.
describe("an app opened with no signal", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    onlineManager.setOnline(true);
  });

  it("starts offline when the device says it is", () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    createQueryClient();
    expect(onlineManager.isOnline()).toBe(false);
  });

  // The complement: navigator.onLine true only means a network interface exists (useOnline).
  it("leaves TanStack's own state alone when the device says it's online", () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    createQueryClient();
    expect(onlineManager.isOnline()).toBe(true);
  });

  it("pauses a query over its saved data instead of failing it", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const qc = createQueryClient();
    qc.setQueryData(["saved"], "yesterday's");
    const fetcher = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    const observer = new QueryObserver(qc, { queryKey: ["saved"], queryFn: fetcher, staleTime: 0, retry: false });
    const unsubscribe = observer.subscribe(() => {});
    try {
      await new Promise((r) => setTimeout(r, 20));
      expect(observer.getCurrentResult()).toMatchObject({ data: "yesterday's", fetchStatus: "paused", isError: false });
      expect(fetcher).not.toHaveBeenCalled();
      expect(toast.error).not.toHaveBeenCalled();
    } finally {
      unsubscribe();
    }
  });
});

// A query on dead wifi took about 31 s to fail: 15 s, a retry, and 15 s more.
describe("createQueryClient's retry", () => {
  const fetchCount = async (err: Error) => {
    const queryFn = vi.fn(() => Promise.reject(err));
    await createQueryClient().fetchQuery({ queryKey: ["x"], queryFn, retryDelay: 0 }).catch(() => {});
    return queryFn.mock.calls.length;
  };

  it("doesn't retry a query that timed out", async () => {
    expect(await fetchCount(new ApiError(0, "Timed out", "timeout"))).toBe(1);
  });

  it("still retries any other failure once", async () => {
    expect(await fetchCount(new ApiError(500, "boom"))).toBe(2);
  });
});

describe("query failures", () => {
  const fail = (qc: ReturnType<typeof createQueryClient>, key: string, message: string) =>
    qc.fetchQuery({ queryKey: [key], queryFn: () => Promise.reject(new ApiError(500, message)), retry: false }).catch(() => {});

  // The menu's figures read several lists at once; sonner shows one toast per id.
  it("share one toast when the message is the same, and not when it differs", async () => {
    const qc = createQueryClient();
    await Promise.all([fail(qc, "a", "Something went wrong"), fail(qc, "b", "Something went wrong"), fail(qc, "c", "Too many searches")]);
    const ids = vi.mocked(toast.error).mock.calls.map(([, options]) => options?.id);
    expect(ids).toHaveLength(3);
    expect(ids.every(Boolean)).toBe(true);
    expect(new Set(ids).size).toBe(2);
  });
});
