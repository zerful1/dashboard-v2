import { DOUBLE_TAP_MS } from "@/hooks/useOneTap";
import { lastTap } from "./lastTap";

/** How far a finger strays between the two halves of a double tap, in px. */
const NEAR = 44;

/**
 * Called when a press has taken away what was under the finger, or moved it. The second half of a double tap would land on
 * whatever is there instead: on Save at the foot of a sheet, it opened another page from the menu behind. A press anywhere
 * else is let through.
 */
export function dropSecondTap(): void {
  const tap = lastTap();
  // A keyboard or a screen reader can press with no place at all, and no second half follows it.
  if (!tap || (!tap.x && !tap.y)) return;
  const until = performance.now() + DOUBLE_TAP_MS;
  const drop = (e: MouseEvent) => {
    if (e.detail === 0 || performance.now() > until || Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > NEAR) return;
    e.preventDefault();
    e.stopPropagation();
  };
  // The first is what gives a box the focus, and brings up the keyboard.
  const kinds = ["mousedown", "click"] as const;
  for (const kind of kinds) window.addEventListener(kind, drop, { capture: true });
  setTimeout(() => {
    for (const kind of kinds) window.removeEventListener(kind, drop, { capture: true });
  }, DOUBLE_TAP_MS);
}
