import { useEffect, useState } from "react";

export interface Viewport {
  w: number;
  h: number;
}

const read = (): Viewport => ({ w: document.documentElement.clientWidth || window.innerWidth, h: window.innerHeight });

/** The window's size, ignoring the small changes of height a phone makes for its address bar and keyboard. */
export function useViewport(): Viewport {
  const [view, setView] = useState(read);
  useEffect(() => {
    const onResize = () =>
      setView((was) => {
        const now = read();
        const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? "");
        return now.w === was.w && (typing || Math.abs(now.h - was.h) < 120) ? was : now;
      });
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return view;
}
