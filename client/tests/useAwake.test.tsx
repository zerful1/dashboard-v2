import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { AWAKE_MS, useAwake } from "../src/hooks/useAwake";

/** A lock as the browser gives one: it says when it is let go. */
const lock = () => {
  const l = { released: false, release: vi.fn(async () => void (l.released = true)) };
  return l;
};
let locks: ReturnType<typeof lock>[] = [];
const request = vi.fn(async () => {
  const l = lock();
  locks.push(l);
  return l;
});
const seen = (state: DocumentVisibilityState) => {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
  document.dispatchEvent(new Event("visibilitychange"));
};
const settle = () => act(async () => {});

describe("useAwake", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    locks = [];
    request.mockClear();
    Object.defineProperty(navigator, "wakeLock", { value: { request }, configurable: true });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    delete (navigator as { wakeLock?: unknown }).wakeLock;
  });

  it("keeps the screen on while it is on, and lets it go after", async () => {
    const { rerender, unmount } = renderHook(({ on }) => useAwake(on), { initialProps: { on: false } });
    await settle();
    expect(request).not.toHaveBeenCalled();
    rerender({ on: true });
    await settle();
    expect(request).toHaveBeenCalledWith("screen");
    expect(locks[0]!.released).toBe(false);
    unmount();
    await settle();
    expect(locks[0]!.released).toBe(true);
  });

  it("asks again on coming back to the app, since leaving it takes the lock away", async () => {
    renderHook(() => useAwake(true));
    await settle();
    seen("hidden");
    locks[0]!.released = true;
    await settle();
    expect(request).toHaveBeenCalledTimes(1);
    seen("visible");
    await settle();
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("lets a phone left alone sleep, and a touch wakes it again", async () => {
    renderHook(() => useAwake(true));
    await settle();
    await act(() => vi.advanceTimersByTimeAsync(AWAKE_MS - 1000));
    window.dispatchEvent(new Event("pointerdown"));
    await act(() => vi.advanceTimersByTimeAsync(AWAKE_MS - 1000));
    expect(locks[0]!.released).toBe(false);
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(locks[0]!.released).toBe(true);
    window.dispatchEvent(new Event("pointerdown"));
    await settle();
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("does nothing where the browser has no such lock, or refuses one", async () => {
    request.mockRejectedValueOnce(new Error("low battery"));
    renderHook(() => useAwake(true)).unmount();
    await settle();
    delete (navigator as { wakeLock?: unknown }).wakeLock;
    expect(() => renderHook(() => useAwake(true)).unmount()).not.toThrow();
  });
});
