import { useLayoutEffect, useRef, useState, type RefObject } from "react";

export interface Size {
  w: number;
  h: number;
}

/** An element's own size, for a drawing that has to know it; `first` until it is laid out (and in jsdom, always). */
export function useSize<T extends HTMLElement>(first: Size): [RefObject<T | null>, Size] {
  const ref = useRef<T>(null);
  const [size, setSize] = useState(first);
  useLayoutEffect(() => {
    const el = ref.current;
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
  }, []);
  return [ref, size];
}
