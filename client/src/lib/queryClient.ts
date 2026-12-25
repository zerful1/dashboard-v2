import { MutationCache, QueryCache, QueryClient, onlineManager } from "@tanstack/react-query";
import { toast } from "sonner";
import { ApiError } from "@/lib/api";
import { MAX_AGE } from "@/lib/persister";

/** A refresh that failed over figures already on the screen, which look as good as new. */
export const STALE = "Couldn't refresh — showing saved data";

/** A failed write's message: always whether it saved. Offline it matches the banner. Forms render errors inline. */
export function writeFailureMessage(err: unknown): string {
  // api() timed out: a slow write can still land, so not "not saved"; the refetch on settle shows which.
  if (err instanceof ApiError && err.code === "timeout") return "Timed out — may not have saved";
  // The server's words for no session (errors.ts); a wrong password is a 401 too, with words of its own.
  if (err instanceof ApiError && err.status === 401 && err.message === "Not authenticated") return "You're signed out — not saved";
  // The server's own words for a fault it didn't foresee say nothing of the save, which its transaction undid.
  if (err instanceof ApiError) return err.status === 500 ? "Something went wrong — not saved" : err.message;
  // onlineManager only changes on events, so check navigator.onLine (trustworthy when false) here too.
  if (!onlineManager.isOnline() || navigator.onLine === false) return "You're offline — not saved";
  return "Couldn't reach the server — not saved";
}

export function createQueryClient(): QueryClient {
  // Start offline when navigator.onLine is false: onlineManager starts online, so queries would fail over saved data.
  if (navigator.onLine === false) onlineManager.setOnline(false);
  return new QueryClient({
    queryCache: new QueryCache({
      // v5 has no onError of a query's own.
      onError: (err, query) => {
        // A 401 means the session ended, which auth handles; a toast would be noise.
        if (err instanceof ApiError && err.status === 401) return;
        // With nothing to show, the screen says so where it would have been (CLAUDE.md).
        if (query.state.data === undefined) return;
        // The same for the next page of a list, which leaves the rest as it was.
        if (query.state.fetchMeta?.fetchMore) return;
        // By id: one dead server fails every list, and that is one thing to say.
        toast.error(STALE, { id: STALE });
      },
    }),
    mutationCache: new MutationCache({
      // One global failure toast, on the cache: a hook's own onError would replace one in defaultOptions.mutations.
      onError: (err, _variables, _result, mutation) => {
        // A form that shows its own failure opts out.
        if (mutation.options.meta?.errorToast === false) return;
        toast.error(writeFailureMessage(err));
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        // Once, but not after a timeout: dead wifi already waited 15 s.
        retry: (failures, err) => failures < 1 && !(err instanceof ApiError && err.code === "timeout"),
        // Must be >= the persister maxAge, or queries are collected before their persisted copy expires.
        gcTime: MAX_AGE,
      },
      mutations: {
        // Never queue writes offline (CLAUDE.md): the default "online" mode replays them, so they look saved.
        networkMode: "always",
      },
    },
  });
}
