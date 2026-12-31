import { lazy, useState, type ComponentType } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, createMemoryRouter, useLocation } from "react-router-dom";
import { AppLayout } from "../src/layout/AppLayout";
import { createQueryClient } from "../src/lib/queryClient";
import * as apiModule from "../src/lib/api";

vi.mock("@/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u1", email: "a@b.com", demo: false }, loading: false, logout: vi.fn() }),
}));

const NAMES = { "/": "Home", "/weight": "Weight", "/gym": "Gym", "/nutrition": "Food", "/insights": "Insights", "/habits": "Habits", "/settings": "Settings" };
const built = vi.fn();
/** What each page was told its address is, as it was drawn. */
const told = vi.fn();
const page = (name: string) =>
  function Page() {
    const { pathname, state, search } = useLocation();
    told(name, pathname, state, search);
    const [taps, setTaps] = useState(() => (built(name), 0));
    return (
      <>
        <button onClick={() => setTaps(taps + 1)}>
          {name} {taps}
        </button>
      </>
    );
  };
const PAGES = Object.fromEntries(Object.entries(NAMES).map(([to, name]) => [to, page(name)]));

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 23, 22, 0) });
  vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => Promise.reject(new Error(`unmocked path: ${path}`)));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

async function renderApp(at = "/", loaders: Record<string, () => Promise<null>> = {}, pages: Record<string, ComponentType> = PAGES) {
  const router = createMemoryRouter([{ element: <AppLayout pages={pages} />, children: Object.keys(PAGES).map((path) => ({ path, element: null, loader: loaders[path] })) }], { initialEntries: [at] });
  const { container } = render(
    <QueryClientProvider client={createQueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  // The others are built once the open page has had time to itself.
  await wait(2000);
  const panel = (to: string) => container.querySelector<HTMLElement>(`[data-panel="${to}"]`);
  const all = () => [...container.querySelectorAll<HTMLElement>("[data-panel]")];
  const strip = panel(at)!.parentElement!.parentElement!;
  const over = async (pages: number) => {
    strip.scrollLeft = pages * window.innerWidth;
    await act(async () => void fireEvent.scroll(strip));
  };
  return {
    router,
    wait,
    panel: (to: string) => panel(to)!,
    strip,
    /** A finger down, and the browser scrolling the strip under it. */
    drag: async (pages: number) => {
      fireEvent.touchStart(strip, { touches: [{ clientX: 300, clientY: 300 }] });
      await over(pages);
    },
    lift: () => act(async () => void fireEvent.touchEnd(strip, { touches: [] })),
    over,
    /** The pages laid out: the open one and those a swipe can bring in. */
    out: () => all().filter((p) => p.style.display !== "none").map((p) => p.dataset.panel),
    open: () => all().filter((p) => !p.hasAttribute("inert")).map((p) => p.dataset.panel),
    path: () => router.state.location.pathname,
  };
}

describe("the strip of pages", () => {
  // The browser scrolls whatever can be scrolled for an arrow: the next page came up, shut, with the menu still on this one.
  it("isn't scrolled by an arrow key pressed on something in a page", async () => {
    const { panel } = await renderApp("/gym");
    const button = panel("/gym").querySelector("button")!;
    const goesOn = (on: Element, init: KeyboardEventInit) => fireEvent.keyDown(on, init);
    expect([goesOn(button, { key: "ArrowRight" }), goesOn(button, { key: "ArrowLeft" })]).toEqual([false, false]);
    // After a click on nothing the key goes to the page's body, and the browser still scrolls what was clicked.
    expect(goesOn(document.body, { key: "ArrowRight" })).toBe(false);
    // Down the page, Back, and along what is being typed are the browser's.
    const box = button.parentElement!.appendChild(document.createElement("input"));
    expect([goesOn(button, { key: "ArrowDown" }), goesOn(button, { key: "ArrowLeft", altKey: true }), goesOn(box, { key: "ArrowRight" })]).toEqual([true, true, true]);
    const plates = button.parentElement!.appendChild(document.createElement("div"));
    plates.className = "overflow-x-auto";
    expect(goesOn(plates, { key: "ArrowRight" })).toBe(true);
    [box, plates].forEach((x) => x.remove());
  });

  it("stands on the open page, with one laid out each side and the rest put aside", async () => {
    const { out, open, strip } = await renderApp("/gym");
    expect(strip.scrollLeft).toBe(2 * window.innerWidth);
    expect(out()).toEqual(["/weight", "/gym", "/nutrition"]);
    expect(open()).toEqual(["/gym"]);
    expect(built).toHaveBeenCalledTimes(7);
  });

  it("opens the page already built once a swipe is past the middle, and moves the address when it stops", async () => {
    const { drag, over, lift, open, out, path, wait, strip } = await renderApp("/gym");
    built.mockClear();
    await drag(2.4);
    expect(open()).toEqual(["/gym"]);
    await over(2.6);
    expect(open()).toEqual(["/nutrition"]);
    // The browser has hold of the strip, so nothing else may move it.
    expect(strip.scrollLeft).toBe(2.6 * window.innerWidth);
    expect(path()).toBe("/gym");
    await lift();
    await over(3);
    await wait(200);
    expect(path()).toBe("/nutrition");
    expect(out()).toEqual(["/gym", "/nutrition", "/insights"]);
    expect(built).not.toHaveBeenCalledWith("Food");
  });

  it("goes nowhere when a swipe comes back, or while a finger still holds the strip", async () => {
    const { drag, over, lift, open, path, wait, router } = await renderApp("/gym");
    await drag(2.6);
    await wait(1000);
    expect(path()).toBe("/gym");
    await over(2);
    await lift();
    await wait(200);
    expect(open()).toEqual(["/gym"]);
    expect(router.state.historyAction).toBe("POP");
  });

  it("keeps up when the next swipe comes before the last page has arrived", async () => {
    // Habits takes a moment to arrive, as on a busy phone.
    let arrive = () => {};
    const slow = { "/habits": () => new Promise<null>((done) => (arrive = () => done(null))) };
    const { drag, over, lift, open, path, wait, strip } = await renderApp("/insights", slow);
    await drag(5);
    await lift();
    await wait(200);
    expect(path()).toBe("/insights");
    await drag(5.6);
    expect(open()).toEqual(["/settings"]);
    await act(async () => arrive());
    expect(open()).toEqual(["/settings"]);
    await over(6);
    await lift();
    await wait(200);
    expect([open(), path(), strip.scrollLeft]).toEqual([["/settings"], "/settings", 6 * window.innerWidth]);
  });

  it("goes back to a page swiped back to before the other one arrived", async () => {
    let arrive = () => {};
    const slow = { "/habits": () => new Promise<null>((done) => (arrive = () => done(null))) };
    const { drag, lift, open, path, wait } = await renderApp("/insights", slow);
    await drag(5);
    await lift();
    await wait(200);
    await drag(4);
    await lift();
    await wait(200);
    await act(async () => arrive());
    await wait(200);
    expect([open(), path()]).toEqual([["/insights"], "/insights"]);
  });

  it("still opens a page from a link after a swipe that looked at it and came back", async () => {
    const { drag, over, lift, open, path, wait, router } = await renderApp("/");
    await drag(0.6);
    expect(open()).toEqual(["/weight"]);
    await over(0);
    await lift();
    await wait(200);
    expect(open()).toEqual(["/"]);
    await act(() => router.navigate("/weight"));
    await wait(200);
    expect([open(), path()]).toEqual([["/weight"], "/weight"]);
  });

  it("still opens a page from a link after it was tapped and called off", async () => {
    const slow = { "/weight": vi.fn(() => Promise.resolve(null)).mockImplementationOnce(() => new Promise<null>(() => {})) };
    const { open, path, wait, router } = await renderApp("/", slow);
    const menu = (name: string) => screen.getAllByRole("link", { name: new RegExp(`^${name}`) })[0]!;
    await act(async () => void fireEvent.click(menu("Weight")));
    await act(async () => void fireEvent.click(menu("Home")));
    await wait(200);
    expect([open(), path()]).toEqual([["/"], "/"]);
    await act(() => router.navigate("/weight"));
    await wait(200);
    expect([open(), path()]).toEqual([["/weight"], "/weight"]);
  });

  it("keeps the open page when another one can't be built, and says so on that one", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const Habits = lazy(() => Promise.reject<{ default: () => null }>(new Error("no signal")));
    const { open, router, wait } = await renderApp("/", {}, { ...PAGES, "/habits": Habits });
    expect(open()).toEqual(["/"]);
    expect(screen.getByText("Home 0")).toBeInTheDocument();
    await act(() => router.navigate("/habits"));
    await wait(200);
    expect(open()).toEqual(["/habits"]);
    expect(screen.getByText("This page failed to load.")).toBeVisible();
  });

  it("waits for the strip to finish when the phone is slow to say it is still moving", async () => {
    const { drag, over, lift, open, path, wait } = await renderApp("/habits");
    await drag(5.3);
    await lift();
    await wait(500);
    expect(path()).toBe("/habits");
    await over(5.7);
    await over(6);
    await wait(200);
    expect([open(), path()]).toEqual([["/settings"], "/settings"]);
  });

  it("puts one step in the history for two quick swipes", async () => {
    const { drag, over, lift, path, wait, router, strip } = await renderApp("/gym");
    await drag(3);
    await lift();
    await wait(50);
    await drag(3.6);
    await over(4);
    await lift();
    await wait(200);
    expect(path()).toBe("/insights");
    expect(strip.scrollLeft).toBe(4 * window.innerWidth);
    await act(() => router.navigate(-1));
    expect(path()).toBe("/gym");
    expect(strip.scrollLeft).toBe(2 * window.innerWidth);
  });

  it("does not take the phone being turned for a swipe", async () => {
    const { over, open } = await renderApp("/gym");
    await over(4);
    expect(open()).toEqual(["/gym"]);
  });

  it("does not take the move a tapped link makes for a swipe", async () => {
    const { strip, lift, over, open, router, wait } = await renderApp("/settings");
    fireEvent.touchStart(strip, { touches: [{ clientX: 300, clientY: 300 }] });
    await lift();
    await act(() => router.navigate("/nutrition"));
    await over(2);
    await wait(200);
    expect(open()).toEqual(["/nutrition"]);
  });

  it("builds a page afresh once it has been left", async () => {
    const { wait, drag, lift } = await renderApp("/gym");
    fireEvent.click(screen.getByText("Gym 0"));
    expect(screen.getByText("Gym 1")).toBeInTheDocument();
    await drag(3);
    expect(screen.getByText("Gym 1")).toBeInTheDocument();
    await lift();
    await wait(200);
    expect(screen.getByText("Gym 0")).toBeInTheDocument();
  });

  it("builds the others again when the day changes, and leaves the open one as it is", async () => {
    const { wait } = await renderApp("/gym");
    fireEvent.click(screen.getByText("Gym 0"));
    built.mockClear();
    await wait(3 * 60 * 60_000);
    expect(built.mock.calls.flat().sort()).toEqual(["Food", "Habits", "Home", "Insights", "Settings", "Weight"]);
    expect(screen.getByText("Gym 1")).toBeInTheDocument();
  });

  it("gives a page what a link sent it, on a fresh start, and tells no other page", async () => {
    const { router, wait } = await renderApp("/");
    built.mockClear();
    told.mockClear();
    await act(() => router.navigate("/gym?open=split", { state: { lift: "Row" } }));
    await wait(100);
    expect(built).toHaveBeenCalledWith("Gym");
    expect(told).toHaveBeenCalledWith("Gym", "/gym", { lift: "Row" }, "?open=split");
    const others = told.mock.calls.filter(([name]) => name !== "Gym");
    expect(others.length).toBeGreaterThan(0);
    for (const [name, pathname, state, search] of others) {
      expect([pathname, state, search]).toEqual([Object.entries(NAMES).find(([, n]) => n === name)![0], null, ""]);
    }
  });
});
