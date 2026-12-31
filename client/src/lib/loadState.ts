import type { UseQueryResult } from "@tanstack/react-query";

/** Waiting for a signal with nothing saved counts as failed: a paused query stays pending, so its spinner would never end. */
export function loadState({ isPending, isError, isPaused }: Pick<UseQueryResult, "isPending" | "isError" | "isPaused">): { isPending: boolean; isError: boolean } {
  const stuck = isPending && isPaused;
  return { isPending: isPending && !stuck, isError: isError || stuck };
}
