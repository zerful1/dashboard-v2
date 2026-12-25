import { createSyncStoragePersister } from "@tanstack/query-sync-storage-persister";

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
