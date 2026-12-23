import { useLayoutEffect, useRef, useState, type MouseEvent } from "react";

/** The four corners' borders: top left, top right, bottom left, bottom right. */
export const CORNERS = [
  "border-t-[1.5px] border-l-[1.5px]",
  "border-t-[1.5px] border-r-[1.5px]",
  "border-b-[1.5px] border-l-[1.5px]",
  "border-b-[1.5px] border-r-[1.5px]",
];

/** The way into the map. */
export const MapIcon = () => (
  <svg data-corner width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
    <path d="M1 8V1h7M14 1h7v7M1 14v7h7M21 14v7h-7" />
  </svg>
);

/** The page the menu points at: the one just tapped, from the next frame, while the page itself is still being built. */
export function useTapped(at: string | null): [string | null, (e: MouseEvent, to: string) => void] {
  const [tap, setTap] = useState<{ to: string; from: string | null } | null>(null);
  // The page has arrived, so the address is right again.
  if (tap && tap.from !== at) setTap(null);
  const onTap = (e: MouseEvent, to: string) => {
    // These open the page in another tab and leave this one where it is.
    if (!(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) setTap({ to, from: at });
  };
  return [tap?.to ?? at, onTap];
}

/** The four corners round where you are. They travel along the trail when the page changes. */
export function Lens({ at, top, bottom, pad }: {
  /** A selector for everything the corners go round, inside the trail. */
  at: string;
  /** Its box, measured from the trail's top. */
  top: number;
  bottom: number;
  pad: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [span, setSpan] = useState<[number, number] | null>(null);
  useLayoutEffect(() => {
    const nav = ref.current?.closest("nav");
    if (!nav) return;
    const measure = () => {
      const n = nav.getBoundingClientRect();
      const r = [...nav.querySelectorAll(at)].map((e) => e.getBoundingClientRect()).filter((b) => b.width);
      setSpan(r.length ? [Math.min(...r.map((b) => b.left)) - n.left - pad, Math.max(...r.map((b) => b.right)) - n.left + pad] : null);
    };
    measure();
    void document.fonts?.ready.then(measure);
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(measure);
    watch.observe(nav);
    nav.querySelectorAll(at).forEach((e) => watch.observe(e));
    return () => watch.disconnect();
  }, [at, pad]);

  return (
    <span ref={ref} aria-hidden="true" className="pointer-events-none absolute inset-0 z-10" hidden={!span}>
      {span &&
        CORNERS.map((c, i) => (
          <span
            key={c}
            className={`absolute top-0 left-0 h-2 w-2 border-accent transition-transform duration-[240ms] ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none ${c}`}
            style={{ transform: `translate(${i % 2 ? span[1] - 8 : span[0]}px,${i > 1 ? bottom - 8 : top}px)` }}
          />
        ))}
    </span>
  );
}
