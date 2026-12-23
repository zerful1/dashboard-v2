import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";

/** Takes what a link sent along (`state: { [name]: … }`), once: Back and a reload bring the state with them, so it is cleared. */
export function useSent<T>(name: string, take: (value: T) => void): void {
  const { state, pathname, search } = useLocation();
  const navigate = useNavigate();
  const sent = (state as Record<string, unknown> | null)?.[name] as T | undefined;
  useEffect(() => {
    if (sent === undefined) return;
    take(sent);
    void navigate(pathname + search, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each thing sent
  }, [sent]);
}
