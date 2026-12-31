import { useEffect, useMemo, useRef } from "react";

/**
 * Meta for a write whose form says itself why it failed (lib/queryClient.ts). It can only do that while it is open: a sheet
 * closed on a slow signal took the news with it, so from then on the failure is a toast, as any other write's is.
 */
export function useFormFailure(open = true) {
  const there = useRef(false);
  useEffect(() => {
    there.current = open;
    return () => void (there.current = false);
  }, [open]);
  return useMemo(() => ({ errorToast: () => !there.current }), []);
}
