import { useSyncExternalStore } from "react";

function matches(query: string) {
  // Absent in jsdom, so tests see the phone layout.
  const media = () => (typeof window.matchMedia === "function" ? window.matchMedia(query) : null);
  const subscribe = (changed: () => void) => {
    const m = media();
    m?.addEventListener("change", changed);
    return () => m?.removeEventListener("change", changed);
  };
  return function useMedia(): boolean {
    return useSyncExternalStore(subscribe, () => media()?.matches ?? false);
  };
}

/** True on the website layout, from Tailwind's `lg`. Only for markup that truly differs; keep what someone typed above the switch.
 *  In rem, as the styles' own switches are: large text set in the browser moves them all, and one in px would draw half of each layout. */
export const useWide = matches("(min-width: 64rem)");

/** And from its `xl`, where a desktop has room to spare. */
export const useRoomy = matches("(min-width: 80rem)");

/** Tailwind's own `short`: a laptop's window, under the browser's bars. */
export const useShort = matches("(min-width: 64rem) and (max-height: 820px)");

/** Worked with a mouse or a trackpad, and so with a keyboard, not with a finger. */
export const useMouse = matches("(hover: hover) and (pointer: fine)");

/** The phone or computer is set to reduce motion. */
export const useStill = matches("(prefers-reduced-motion: reduce)");
