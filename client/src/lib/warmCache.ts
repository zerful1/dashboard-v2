/** The service worker's cache by name; must match `CACHE` in public/sw.js (tests/warmCache.test.ts). */
export const OFFLINE_CACHE = "dashboard-v2";

/** The build's scripts, styles and fonts: what a page needs to open and to look like itself. */
const CODE = /^\/static\/(js|css|font)\/.+\.(js|css|woff2)$/;

interface Deps {
  fetch: typeof fetch;
  caches: CacheStorage;
  /** The scripts this page was started with. */
  running?: string[];
}

const started = () => [...document.querySelectorAll<HTMLScriptElement>("script[src]")].map((s) => new URL(s.src).pathname);

/** Saves every page's code from the build manifest so unopened pages open offline; best effort, drops old deploys. */
export async function warmOfflineCache({ fetch: fetchFn, caches: store, running = started() }: Deps = { fetch, caches }): Promise<void> {
  try {
    const res = await fetchFn("/asset-manifest.json", { cache: "no-store" });
    if (!res.ok) return;
    const { allFiles } = (await res.json()) as { allFiles?: unknown };
    if (!Array.isArray(allFiles)) return;
    const wanted = new Set(allFiles.filter((f): f is string => typeof f === "string" && CODE.test(f)));
    // An empty list is a manifest that can't be trusted, not a build with no code.
    if (wanted.size === 0) return;

    const cache = await store.open(OFFLINE_CACHE);
    for (const url of wanted) {
      if (await cache.match(url, { ignoreVary: true })) continue;
      const asset = await fetchFn(url);
      // Never a missing file answered with the app's HTML, which would be cached as the chunk.
      const type = asset.headers.get("content-type") ?? "";
      if (asset.ok && !type.includes("text/html")) await cache.put(url, asset);
    }
    // On a slow signal the saved app opens before the new one has come (sw.js), and its other pages are still wanted.
    if (running.some((file) => CODE.test(file) && !wanted.has(file))) return;
    for (const request of await cache.keys()) {
      const { pathname } = new URL(request.url);
      if (CODE.test(pathname) && !wanted.has(pathname)) await cache.delete(request);
    }
  } catch {
    // Offline, a full disk, a blocked store: the app works without it.
  }
}

/** Someone on a metered connection asked the browser to spend less. */
export const savesData = (): boolean => (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;

/** Starts the warm-up once the app has loaded and the browser is idle. */
export function scheduleWarmOfflineCache(): void {
  if (typeof caches === "undefined") return;
  if (savesData()) return;
  const idle = window.requestIdleCallback ?? ((run: () => void) => window.setTimeout(run, 3000));
  idle(() => void warmOfflineCache());
}
