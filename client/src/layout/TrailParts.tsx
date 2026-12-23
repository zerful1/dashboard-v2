import { useLayoutEffect, useRef, useState } from "react";

const CORNERS = [
  "border-t-[1.5px] border-l-[1.5px]",
  "border-t-[1.5px] border-r-[1.5px]",
  "border-b-[1.5px] border-l-[1.5px]",
  "border-b-[1.5px] border-r-[1.5px]",
];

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
            className={`absolute top-0 left-0 h-2 w-2 border-accent transition-transform duration-[320ms] ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none ${c}`}
            style={{ transform: `translate(${i % 2 ? span[1] - 8 : span[0]}px,${i > 1 ? bottom - 8 : top}px)` }}
          />
        ))}
    </span>
  );
}
