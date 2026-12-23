import { useCallback, useEffect, useState } from "react";

/**
 * The page to show as open: the one just asked for, from the next frame, while the page itself is still being built.
 * The router keeps the old page up until the new one is ready, which read as the tap doing nothing.
 */
export function useTapped(at: string | null): [to: string | null, tap: (to: string) => void] {
  const [tapped, setTapped] = useState<{ to: string; from: string | null } | null>(null);
  // It has arrived, so the address decides again.
  if (tapped && tapped.from !== at) setTapped(null);
  // Back before it arrived: the address never changes, so nothing else would end the wait.
  useEffect(() => {
    const back = () => setTapped(null);
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  const tap = useCallback((to: string) => setTapped(to === at ? null : { to, from: at }), [at]);
  return [tapped?.to ?? at, tap];
}
