import { createSyncStoragePersister } from "@tanstack/query-sync-storage-persister";
import type { QueryClient } from "@tanstack/react-query";
import type { Persister } from "@tanstack/react-query-persist-client";

/** The persisted query cache, in its own module so AuthProvider can purge it without an import cycle via App. */
export const MAX_AGE = 1000 * 60 * 60 * 24; // 24h

/** Reading it throws without a DOM, and where the browser refuses site data; the persister is then an inert no-op. */
function storage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

export const persister = createSyncStoragePersister({ storage: storage(), key: "dashboard-query-cache" });

/** Saves nothing while a write is on its way: shown before its answer (showAtOnce), a set was still there when the app was
 *  opened again, as saved, and gone at the next refresh. The write's own end is a change too, and saves what is true then. */
export const savesWhatIsSaved = (to: Persister, qc: QueryClient): Persister => ({
  ...to,
  persistClient: (client) => (qc.isMutating() > 0 ? undefined : to.persistClient(client)),
});
