import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";

/** Asks again for everything on the page that failed. */
export function useRetryFailed(): () => void {
  const qc = useQueryClient();
  return useCallback(() => void qc.refetchQueries({ type: "active", predicate: (q) => q.state.status === "error" }), [qc]);
}
