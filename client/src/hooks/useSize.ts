import { useLayoutEffect, useRef, useState, type RefObject } from "react";

export interface Size {
  w: number;
  h: number;
}

/** An element's own size, for a drawing that has to know it; `first` until it is laid out (and in jsdom, always). */
export function useSize<T extends HTMLElement>(first: Size): [RefObject<T | null>, Size] {
  const ref = useRef<T>(null);
  const [size, setSize] = useState(first);
  // Looked for after every render: a chart can appear, or be replaced, long after its owner does.
  const [el, setEl] = useState<T | null>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the same element again is no update, so it stops there
  useLayoutEffect(() => setEl(ref.current));
  useLayoutEffect(() => {
    if (!el) return;
    const read = () => {
      const [w, h] = [el.clientWidth, el.clientHeight];
      if (w > 0) setSize((s) => (s.w === w && s.h === h ? s : { w, h }));
    };
    read();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, [el]);
  return [ref, size];
}
