import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useMotionSafe } from "../src/lib/motion";

/** The link between the OS preference and the boolean every animated component branches on. */
describe("useMotionSafe", () => {
  afterEach(() => vi.unstubAllGlobals());

  const asks = (reduce: boolean) => {
    const media = Object.assign(new EventTarget(), { matches: reduce });
    vi.stubGlobal("matchMedia", (query: string) => (query === "(prefers-reduced-motion: reduce)" ? media : { matches: false }));
    return media;
  };

  it("is true when the OS has no reduced-motion preference", () => {
    asks(false);
    expect(renderHook(() => useMotionSafe()).result.current).toBe(true);
  });

  it("is FALSE when the OS asks for reduced motion, from the moment it does", () => {
    const media = asks(false);
    const { result } = renderHook(() => useMotionSafe());
    media.matches = true;
    act(() => void media.dispatchEvent(new Event("change")));
    expect(result.current).toBe(false);
  });

  it("is true where there is nothing to ask", () => {
    vi.stubGlobal("matchMedia", undefined);
    expect(renderHook(() => useMotionSafe()).result.current).toBe(true);
  });
});
