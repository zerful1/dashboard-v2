import { useCallback, useRef } from "react";

/** A double tap's second half comes this soon after the first. */
export const DOUBLE_TAP_MS = 400;

/** True for a press, and false for another within 400 ms: what a double tap does twice, or does to whatever has moved under the finger. */
export function useOneTap(): () => boolean {
  const last = useRef(Number.NEGATIVE_INFINITY);
  return useCallback(() => {
    const now = performance.now();
    if (now - last.current < DOUBLE_TAP_MS) return false;
    last.current = now;
    return true;
  }, []);
}
