import { useCallback, useEffect, useState } from "react";

interface Tapped {
  to: string;
  /** The address when it was asked for. */
  from: string | null;
  /** Pages asked for just before, which may still arrive first and must not undo this one. */
  via: string[];
}

/**
 * The page to show as open: the one just asked for, from the next frame, while the page itself is still being built.
 * The router keeps the old page up until the new one is ready, which read as the tap doing nothing.
 */
export function useTapped(at: string | null): [to: string | null, tap: (to: string) => void, clear: () => void] {
  const [tapped, setTapped] = useState<Tapped | null>(null);
  if (tapped && tapped.from !== at) {
    // One asked for earlier has arrived late; otherwise the address decides again.
    setTapped(at !== null && at !== tapped.to && tapped.via.includes(at) ? { ...tapped, from: at, via: [] } : null);
  }
  const clear = useCallback(() => setTapped(null), []);
  // Back before it arrived: the address never changes, so nothing else would end the wait.
  useEffect(() => {
    window.addEventListener("popstate", clear);
    return () => window.removeEventListener("popstate", clear);
  }, [clear]);
  const tap = useCallback(
    (to: string) => setTapped((was) => (was ? { to, from: at, via: [...was.via, was.to] } : to === at ? null : { to, from: at, via: [] })),
    [at],
  );
  return [tapped?.to ?? at, tap, clear];
}
