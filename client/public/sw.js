/* Minimal runtime cache. Bump CACHE to expire every old entry at once. */
const CACHE = 'dashboard-v2';

/** How long a page waits for the network before the saved app opens instead. On a signal that stalls, neither an answer nor a
 *  failure comes for most of a minute. */
const WAIT_MS = 3000;

const isHtml = (res) => (res.headers.get('content-type') || '').includes('text/html');

/** Saves the app, once the code it starts with is saved: a signal lost in between would leave a page that can't start. */
async function keepShell(res) {
  const html = await res.clone().text();
  const cache = await caches.open(CACHE);
  await Promise.all(
    (html.match(/\/static\/[^"']+\.(?:js|css)/g) || []).map(async (file) => {
      if (await cache.match(file, { ignoreVary: true })) return;
      const code = await fetch(file);
      if (!code.ok || isHtml(code)) throw new Error(`${file} is missing`);
      await cache.put(file, code);
    }),
  );
  await cache.put('/index.html', res);
}

/** The network's page, or the saved one when the network is down, too slow, or answers with a fault of its own. */
async function page(live) {
  const late = new Promise((done) => setTimeout(done, WAIT_MS));
  const res = await Promise.race([live.catch(() => undefined), late]);
  if (res && res.status < 500) return res;
  return (await caches.match('/index.html')) || live;
}

self.addEventListener('install', (e) => {
  // Shell only; hashed assets are cached as requested. addAll is atomic: one failure rejects the install.
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/index.html'])));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const { request } = e;
  const url = new URL(request.url);

  // Anything but a plain GET is a write: never touch it.
  if (request.method !== 'GET') return;
  if (url.origin !== self.location.origin) return;

  /** Never cache /api (same-origin: one user's JSON would outlive sign-out); must stay the first rule. */
  if (url.pathname.startsWith('/api')) return;

  // Hashed build output: the filename changes with the content, so a hit is never stale.
  if (url.pathname.startsWith('/static/')) {
    e.respondWith(
      // Hashed, so the name alone says which file it is. A host's "Vary: Origin" would hide a saved font.
      caches.match(request, { ignoreVary: true }).then(
        (hit) =>
          hit ||
          fetch(request).then((res) => {
            // Never save the shell under an asset's name (a host's 200 for a missing file).
            if (res.ok && !isHtml(res)) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(request, copy));
            }
            return res;
          }),
      ),
    );
    return;
  }

  // Navigations: network first so a deploy lands at once, and one that comes late is saved for the next time.
  if (request.mode === 'navigate') {
    const live = fetch(request);
    e.waitUntil(
      live
        // Only a REAL shell: fetch() resolves on a 500, a link can open a plain file such as licences.txt, and offline
        // cannot replace a bad one.
        .then((res) => (res.ok && !res.redirected && isHtml(res) ? keepShell(res.clone()) : undefined))
        .catch(() => {}),
    );
    e.respondWith(page(live));
  }
});
