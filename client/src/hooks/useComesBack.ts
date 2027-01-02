import { useCallback, useRef } from "react";
import { takesFocus } from "@/lib/focusBack";

/**
 * For a button that gives way to what it opens, and returns when another one closes that: Edit, then Done. Its ref, and what
 * Done calls, so that the focus goes back to it. Left alone, the focus went to the nearest box, where nothing shows it.
 */
export function useComesBack(): [button: (el: HTMLElement | null) => void, closes: () => void] {
  const due = useRef(false);
  const button = useCallback((el: HTMLElement | null) => {
    if (!el || !due.current) return;
    due.current = false;
    takesFocus(el);
    // It can stand a screen further down. Only someone at a keyboard is taken there, not a thumb on Done.
    if (el.matches(":focus-visible")) el.scrollIntoView?.({ block: "nearest" });
  }, []);
  const closes = useCallback(() => {
    due.current = true;
  }, []);
  return [button, closes];
}
