import { useEffect } from "react";
import { useOnline } from "@/hooks/useOnline";
import { announce } from "@/lib/announce";

const WORDS = "Offline — showing saved data. Changes won’t save.";

// Why navigator.onLine is trusted only when false: see useOnline.
export function OfflineBanner() {
  const offline = !useOnline();

  // Said from the place that is always there: a reader misses words that come with their own.
  useEffect(() => {
    if (offline) announce(WORDS);
  }, [offline]);

  if (!offline) return null;

  return (
    <div className="no-halo flex min-h-11 items-center border-b border-caution bg-bg px-side py-1.5 text-sm text-balance lg:px-(--m)">
      <span>{WORDS}</span>
    </div>
  );
}
