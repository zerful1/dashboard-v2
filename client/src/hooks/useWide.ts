import { useSyncExternalStore } from "react";

/** In rem, as the styles' own switches are: large text set in the browser moves them all, and one in px would draw half of each layout. */
function from(rem: number) {
  // Absent in jsdom, so tests see the phone layout.
  const media = () => (typeof window.matchMedia === "function" ? window.matchMedia(`(min-width: ${rem}rem)`) : null);
  const subscribe = (changed: () => void) => {
    const m = media();
    m?.addEventListener("change", changed);
    return () => m?.removeEventListener("change", changed);
  };
  return function useFrom(): boolean {
    return useSyncExternalStore(subscribe, () => media()?.matches ?? false);
  };
}

/** True on the website layout, from Tailwind's `lg`. Only for markup that truly differs; keep what someone typed above the switch. */
export const useWide = from(64);

/** And from its `xl`, where a desktop has room to spare. */
export const useRoomy = from(80);
