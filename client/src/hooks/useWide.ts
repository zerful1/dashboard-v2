import { useSyncExternalStore } from "react";

/** Where the website layout takes over: Tailwind's `lg`, which the CSS switches use too. */
const WIDE = "(min-width: 1024px)";
// Absent in jsdom, so tests see the phone layout.
const media = () => (typeof window.matchMedia === "function" ? window.matchMedia(WIDE) : null);

const subscribe = (changed: () => void) => {
  const m = media();
  m?.addEventListener("change", changed);
  return () => m?.removeEventListener("change", changed);
};

/** True from 1024 px. Only for markup that truly differs; keep what someone typed above the switch. */
export const useWide = (): boolean => useSyncExternalStore(subscribe, () => media()?.matches ?? false);
