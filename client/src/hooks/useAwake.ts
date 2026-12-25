import { useEffect } from "react";

/** Left alone this long, the screen may sleep: a phone forgotten on a bench must not run flat. */
export const AWAKE_MS = 10 * 60_000;

/** Keeps the screen on while `on`, so a rest between sets doesn't end at the lock screen. A browser may refuse, and nothing depends on it. */
export function useAwake(on: boolean): void {
  useEffect(() => {
    if (!on || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let asking = false;
    let over = false;
    let idle = 0;
    const release = () => {
      void lock?.release();
      lock = null;
    };
    const ask = async () => {
      // The browser takes it back whenever the app is left, so coming back asks again.
      if (document.visibilityState !== "visible") return;
      window.clearTimeout(idle);
      idle = window.setTimeout(release, AWAKE_MS);
      if (asking || (lock && !lock.released)) return;
      asking = true;
      try {
        lock = await navigator.wakeLock.request("screen");
        if (over) release();
      } catch {
        // Refused, by a low battery say.
      } finally {
        asking = false;
      }
    };
    void ask();
    document.addEventListener("visibilitychange", ask);
    window.addEventListener("pointerdown", ask, { passive: true });
    return () => {
      over = true;
      window.clearTimeout(idle);
      document.removeEventListener("visibilitychange", ask);
      window.removeEventListener("pointerdown", ask);
      release();
    };
  }, [on]);
}
