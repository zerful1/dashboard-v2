import { useEffect } from "react";
import { useBlocker } from "react-router-dom";
import { anySheetOpen, closeTopSheet } from "@/lib/openSheets";

/** Back (or a swipe back) with a sheet open closes it and stays; links and code navigation are never held up. */
export function useBackClosesSheet(): void {
  const blocker = useBlocker(({ historyAction }) => historyAction === "POP" && anySheetOpen());
  useEffect(() => {
    if (blocker.state !== "blocked") return;
    closeTopSheet();
    // The router has already put the history entry back, so nothing is left behind to press through.
    blocker.reset();
  }, [blocker]);
}
