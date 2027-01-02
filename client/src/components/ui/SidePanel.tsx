import { useLayoutEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * What is chosen in a desktop's list, standing beside it. It stays while the list goes by, and scrolls by itself: it ends with
 * the window wherever it stands, and its name stays on top of what passes under it.
 */
export function SidePanel({ label, name, className, children }: { label: string; name: ReactNode; className?: string; children: ReactNode }) {
  const box = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = box.current!;
    const screen = el.closest("[data-panel]");
    const place = () => {
      // Never above where it sticks: at the end of the page it would grow, and push its own name out under the menu.
      const sticks = (screen?.getBoundingClientRect().top ?? 0) + (parseFloat(getComputedStyle(el).top) || 0);
      el.style.setProperty("--from", `${Math.round(Math.max(sticks, el.getBoundingClientRect().top))}px`);
    };
    place();
    // Captured: the page scrolls in a box of its own, and a scroll doesn't bubble.
    document.addEventListener("scroll", place, { capture: true, passive: true });
    // And when the window, or anything above it, changes size.
    const watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    for (const on of [document.body, el.closest("[data-page]")]) if (on) watch?.observe(on);
    return () => {
      document.removeEventListener("scroll", place, { capture: true });
      watch?.disconnect();
    };
  }, []);
  return (
    <section ref={box} aria-label={label} className={cn("sticky top-14 max-h-[max(240px,calc(100dvh-var(--from,0px)-var(--end)))] min-w-0 overflow-y-auto px-1", className)}>
      {/* data-solid: the land fades out around it, so its black has no edge. */}
      <div data-solid className="sticky top-0 z-[1] -mx-1 bg-bg px-1">
        {name}
      </div>
      {children}
    </section>
  );
}
