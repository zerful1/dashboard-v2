import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/** The worker is plain JS in public/, so it is loaded into a stub ServiceWorkerGlobalScope. */
type Listener = (e: unknown) => void;

function workerSource(): string {
  // Resolved from cwd rather than import.meta.url (not file:// under Vite).
  const src = ["client/public/sw.js", "public/sw.js"].reduce<string | null>((found, rel) => {
    if (found !== null) return found;
    try {
      return readFileSync(resolve(process.cwd(), rel), "utf8");
    } catch {
      return null;
    }
  }, null);
  if (src === null) throw new Error("could not locate public/sw.js");
  return src;
}

function loadWorker(opts: { response?: () => Response | Promise<Response>; saved?: Record<string, string> } = {}) {
  const src = workerSource();
  const listeners: Record<string, Listener> = {};

  const scope = {
    addEventListener: (type: string, fn: Listener) => {
      listeners[type] = fn;
    },
    location: { origin: "https://app.test" },
    skipWaiting: vi.fn(),
    clients: { claim: vi.fn() },
  };

  // A real cache is one store, whichever way it is asked.
  const match = vi.fn(async (asked: string | { url: string }, _how?: object) => {
    const body = opts.saved?.[typeof asked === "string" ? asked : new URL(asked.url).pathname];
    return body === undefined ? undefined : new Response(body);
  });
  const cache = { addAll: vi.fn(), put: vi.fn(), match };
  const caches = {
    open: vi.fn(async () => cache),
    keys: vi.fn(async () => []),
    match,
    delete: vi.fn(async () => true),
  };
  const fetchStub = vi.fn(async () => (opts.response ? opts.response() : new Response("ok")));

  new Function("self", "caches", "fetch", src)(scope, caches, fetchStub);

  return { listeners, caches, cache, fetchStub };
}

function fire(
  listeners: Record<string, Listener>,
  url: string,
  init: { method?: string; mode?: string } = {},
) {
  const respondWith = vi.fn();
  listeners.fetch!({
    request: { url, method: init.method ?? "GET", mode: init.mode ?? "no-cors" },
    respondWith,
    waitUntil: vi.fn(),
  });
  return respondWith;
}

/** Wait for the promise handed to respondWith, then for the detached `caches.open(...).then(put)` chain. */
async function settle(respondWith: ReturnType<typeof vi.fn>) {
  await respondWith.mock.calls[0]?.[0];
  await new Promise((r) => setTimeout(r, 0));
}

describe("service worker", () => {
  /** The rule that matters most, asserted structurally. */
  it("returns on /api before the handler responds to anything", () => {
    const handler = workerSource().slice(workerSource().indexOf("addEventListener('fetch'"));
    const guard = handler.indexOf("startsWith('/api')");
    const firstRespond = handler.indexOf("respondWith");

    expect(guard, "the /api guard is missing").toBeGreaterThan(-1);
    expect(firstRespond, "the fetch handler responds to nothing").toBeGreaterThan(-1);
    expect(guard).toBeLessThan(firstRespond);
  });

  it("never handles /api, so authenticated JSON is never cached", () => {
    const { listeners } = loadWorker();

    for (const path of [
      "/api/weight",
      "/api/workouts/sessions?limit=20",
      "/api/auth/me",
      "/api/profile",
    ]) {
      const respondWith = fire(listeners, `https://app.test${path}`);
      // Not "responds from the network" but not handled AT ALL.
      expect(respondWith, path).not.toHaveBeenCalled();
    }
  });

  it("leaves /api alone even for a navigation-mode GET", () => {
    // The navigation branch has no path guard of its own, so /api has to have returned before reaching it.
    const { listeners } = loadWorker();
    const respondWith = fire(listeners, "https://app.test/api/weight", { mode: "navigate" });
    expect(respondWith).not.toHaveBeenCalled();
  });

  it("ignores writes", () => {
    const { listeners } = loadWorker();
    for (const method of ["POST", "PATCH", "DELETE", "PUT"]) {
      const respondWith = fire(listeners, "https://app.test/static/js/main.js", { method });
      expect(respondWith, method).not.toHaveBeenCalled();
    }
  });

  it("ignores other origins", () => {
    const { listeners } = loadWorker();
    const respondWith = fire(listeners, "https://fonts.example.com/x.woff2");
    expect(respondWith).not.toHaveBeenCalled();
  });

  it("does serve hashed build output", () => {
    // The complement: proves the /api assertions mean something rather than the handler never responding to anything.
    const { listeners } = loadWorker();
    const respondWith = fire(listeners, "https://app.test/static/js/main.abc123.js");
    expect(respondWith).toHaveBeenCalled();
  });

  it("does serve navigations", () => {
    const { listeners } = loadWorker();
    const respondWith = fire(listeners, "https://app.test/gym", { mode: "navigate" });
    expect(respondWith).toHaveBeenCalled();
  });

  it("caches a successful navigation as the offline shell", async () => {
    const { listeners, cache } = loadWorker({
      response: () => new Response("<!doctype html>", { headers: { "content-type": "text/html; charset=utf-8" } }),
    });
    const respondWith = fire(listeners, "https://app.test/gym", { mode: "navigate" });
    await settle(respondWith);
    expect(cache.put).toHaveBeenCalledWith("/index.html", expect.anything());
  });

  it("does NOT cache a plain file opened from a link as the offline shell", async () => {
    // After a look at the licences, every page offline was the licences.
    const { listeners, cache } = loadWorker({ response: () => new Response("MIT", { headers: { "content-type": "text/plain" } }) });
    await settle(fire(listeners, "https://app.test/licences.txt", { mode: "navigate" }));
    expect(cache.put).not.toHaveBeenCalled();
  });

  it("does NOT cache an error page as the offline shell", async () => {
    // fetch() resolves on a 500, so without the res.ok guard a mid-deploy error page becomes the shell.
    const { listeners, cache } = loadWorker({
      response: () => new Response("gateway error", { status: 502 }),
    });
    const respondWith = fire(listeners, "https://app.test/gym", { mode: "navigate" });
    await settle(respondWith);
    expect(cache.put).not.toHaveBeenCalled();
  });

  const HTML = { headers: { "content-type": "text/html; charset=utf-8" } };
  const opened = async (respondWith: ReturnType<typeof vi.fn>) => ((await respondWith.mock.calls[0]![0]) as Response).text();
  const go = (listeners: Record<string, Listener>) => fire(listeners, "https://app.test/gym", { mode: "navigate" });

  // Neither an answer nor a failure: the installed app stood blank for most of a minute, with everything saved.
  it("opens the saved app after three seconds without an answer, and saves the one that comes late", async () => {
    vi.useFakeTimers();
    let answer!: (res: Response) => void;
    const { listeners, cache } = loadWorker({ response: () => new Promise((ok) => (answer = ok)), saved: { "/index.html": "saved app" } });
    const respondWith = go(listeners);
    const done = vi.fn();
    void (respondWith.mock.calls[0]![0] as Promise<Response>).then(done);
    await vi.advanceTimersByTimeAsync(2900);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(await opened(respondWith)).toBe("saved app");
    expect(cache.put).not.toHaveBeenCalled();
    answer(new Response("new app", HTML));
    await vi.waitFor(() => expect(cache.put).toHaveBeenCalledWith("/index.html", expect.anything()));
    vi.useRealTimers();
  });

  it("opens the live app when it comes in time", async () => {
    const { listeners } = loadWorker({ response: () => new Response("new app", HTML), saved: { "/index.html": "saved app" } });
    expect(await opened(go(listeners))).toBe("new app");
  });

  it("opens the saved app over the host's error page, and with no signal", async () => {
    const saved = { "/index.html": "saved app" };
    expect(await opened(go(loadWorker({ response: () => new Response("gateway error", { status: 502 }), saved }).listeners))).toBe("saved app");
    expect(await opened(go(loadWorker({ response: () => Promise.reject(new TypeError("Failed to fetch")), saved }).listeners))).toBe("saved app");
    // A page that isn't there is an answer.
    expect(await opened(go(loadWorker({ response: () => new Response("not here", { status: 404 }), saved }).listeners))).toBe("not here");
  });

  it("shows the host's error page when nothing is saved", async () => {
    expect(await opened(go(loadWorker({ response: () => new Response("gateway error", { status: 502 }) }).listeners))).toBe("gateway error");
  });

  // Cut off in between, the next start would have a page whose code was never saved.
  it("saves a page only with the code it starts with", async () => {
    const page = `<link href="/static/css/index.b.css"><script src="/static/js/index.b.js"></script>`;
    const answers = (js: () => Promise<Response>) => {
      const worker = loadWorker({ saved: { "/static/css/index.b.css": "body{}" } });
      worker.fetchStub.mockImplementation((async (asked: string | { url: string }) =>
        typeof asked === "string" ? js() : new Response(page, HTML)) as never);
      return worker;
    };
    const whole = answers(async () => new Response("run()", { headers: { "content-type": "text/javascript" } }));
    await settle(go(whole.listeners));
    expect(whole.cache.put.mock.calls.map(([name]) => name)).toEqual(["/static/js/index.b.js", "/index.html"]);

    const cutOff = answers(() => Promise.reject(new TypeError("Failed to fetch")));
    await settle(go(cutOff.listeners));
    expect(cutOff.fetchStub).toHaveBeenCalledWith("/static/js/index.b.js");
    expect(cutOff.cache.put).not.toHaveBeenCalled();
  });

  it("caches hashed build output it fetched", async () => {
    // The complement of the next test: an asset that IS one gets saved.
    const { listeners, cache } = loadWorker({
      response: () => new Response("export{}", { headers: { "content-type": "text/javascript" } }),
    });
    const respondWith = fire(listeners, "https://app.test/static/js/async/1.abc.js");
    await settle(respondWith);
    expect(cache.put).toHaveBeenCalledTimes(1);
  });

  // A font is asked for in another way than it was saved, and a host's "Vary: Origin" then hid it offline.
  it("finds a saved asset by its name alone", async () => {
    const { listeners, caches } = loadWorker();
    await settle(fire(listeners, "https://app.test/static/font/mona.abc.woff2"));
    expect(caches.match).toHaveBeenCalledWith(expect.objectContaining({ url: "https://app.test/static/font/mona.abc.woff2" }), { ignoreVary: true });
  });

  it("does NOT cache the app's HTML under an asset's name", async () => {
    // A host answering a missing /static/ file with the shell and a 200 would have it saved as that chunk.
    const { listeners, cache } = loadWorker({
      response: () => new Response("<!doctype html>", { headers: { "content-type": "text/html; charset=utf-8" } }),
    });
    const respondWith = fire(listeners, "https://app.test/static/js/async/1.gone.js");
    await settle(respondWith);
    expect(cache.put).not.toHaveBeenCalled();
  });
});
