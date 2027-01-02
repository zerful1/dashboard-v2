import { useEffect, useState } from "react";

/** How long something ready may stand back for what would move it. */
const MOST_MS = 600;

/**
 * True while what would push `key`'s list about is `pending`: once for each key, and not for long. Once it has been shown it
 * stays, since a failed answer is asked for again by each part of the list that appears, and the two would take turns.
 */
export function useShortWait(key: string | null, pending: boolean): boolean {
  const [shown, setShown] = useState<string | null>(null);
  const waiting = key !== null && key !== shown && pending;
  if (key !== null && key !== shown && !pending) setShown(key);
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setShown(key), MOST_MS);
    return () => clearTimeout(timer);
  }, [waiting, key]);
  return waiting;
}
