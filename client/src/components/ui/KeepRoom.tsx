import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Spinner } from "./Spinner";

/**
 * A block that is fetched again when another day or week is picked. Meanwhile it keeps the height it had, or everything
 * below it would be thrown up and down again. The first time it has none to keep, and `fill-down` holds the rest back.
 */
export function KeepRoom({ waiting, label, children }: { waiting: boolean; label?: string; children?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (waiting || !el || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(() => setHeight(el.offsetHeight));
    watch.observe(el);
    return () => watch.disconnect();
  }, [waiting]);
  return (
    <div ref={ref} style={waiting ? { minHeight: height } : undefined}>
      {waiting ? label && <Spinner label={label} roomKept={height > 0} /> : children}
    </div>
  );
}
