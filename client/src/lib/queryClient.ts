import { MutationCache, QueryCache, QueryClient, onlineManager } from "@tanstack/react-query";
import { toast } from "sonner";
import { ApiError } from "@/lib/api";
import { MAX_AGE } from "@/lib/persister";

/** A refresh that failed over figures already on the screen, which look as good as new. */
export const STALE = "Couldn't refresh — showing saved data";

/** Why a request came to nothing: the server's own words, or that there were none. */
export function failureMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  // onlineManager only changes on events, so check navigator.onLine (trustworthy when false) here too.
  return !onlineManager.isOnline() || navigator.onLine === false ? "You're offline" : "No answer from the server";
}

/** A failed write's message: always whether it saved. Offline it matches the banner. Forms render errors inline. */
export function writeFailureMessage(err: unknown): string {
  // api() timed out: a slow write can still land, so not "not saved"; the refetch on settle shows which.
  if (err instanceof ApiError && err.code === "timeout") return "Timed out — may not have saved";
  // The server's words for no session (errors.ts); a wrong password is a 401 too, with words of its own.
  if (err instanceof ApiError && err.status === 401 && err.message === "Not authenticated") return "You're signed out — not saved";
  // The server's own words for a fault it didn't foresee say nothing of the save, which its transaction undid.
  if (err instanceof ApiError && err.status === 500) return "Something went wrong — not saved";
  // Above that it is the host in front of the server that gave up, perhaps after the save.
  if (err instanceof ApiError) return err.status > 500 ? "Something went wrong — may not have saved" : err.message;
  const why = failureMessage(err);
  // Cut off on the way there or on the way back: only the second was saved, and it can't be told from here.
  return why === "You're offline" ? `${why} — not saved` : `${why} — may not have saved`;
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
        // A form that shows its own failure opts out, for as long as it is open (useFormFailure).
        const toasts = mutation.options.meta?.errorToast;
        if (toasts === false || (typeof toasts === "function" && !toasts())) return;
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
