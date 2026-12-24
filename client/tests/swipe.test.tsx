import { useState } from "react";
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
        {name === "Home" && <input aria-label="Box" />}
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

async function renderApp(at = "/") {
  const router = createMemoryRouter([{ element: <AppLayout pages={PAGES} />, children: Object.keys(PAGES).map((path) => ({ path, element: null })) }], { initialEntries: [at] });
  const { container } = render(
    <QueryClientProvider client={createQueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  // The others are built once the open page has had time to itself.
  await wait(2000);
  const panel = (to: string) => container.querySelector<HTMLElement>(`[data-panel="${to}"]`);
  return {
    router,
    wait,
    panel,
    strip: () => panel("/gym")!.parentElement!,
    /** The pages laid out, in order: the open one and those a finger can bring in. */
    out: () => [...container.querySelectorAll<HTMLElement>("[data-panel]")].filter((p) => p.style.display !== "none").map((p) => `${p.dataset.panel} ${p.style.left}`),
    open: () => [...container.querySelectorAll<HTMLElement>("[data-panel]")].filter((p) => !p.hasAttribute("inert")).map((p) => p.dataset.panel),
  };
}
const at = (x: number, y = 300) => ({ touches: [{ clientX: x, clientY: y }], changedTouches: [{ clientX: x, clientY: y }] });
/** A slow drag, so that only its length counts. */
async function swipe(on: Element, by: number, letGo = true) {
  fireEvent.touchStart(on, at(500));
  fireEvent.touchMove(on, at(500 + by / 2));
  fireEvent.touchMove(on, at(500 + by));
  vi.advanceTimersByTime(400);
  if (letGo) await act(async () => void fireEvent.touchEnd(on, { ...at(500 + by), touches: [] }));
}

describe("the strip of pages", () => {
  it("has the pages on each side of the open one laid out beside it, and the rest put aside", async () => {
    const { out, open } = await renderApp("/gym");
    expect(out()).toEqual(["/weight -100%", "/gym 0%", "/nutrition 100%"]);
    expect(open()).toEqual(["/gym"]);
    expect(built).toHaveBeenCalledTimes(7);
  });

  it("follows the finger, and a swipe opens the page already built", async () => {
    const { strip, open, out, router } = await renderApp("/gym");
    built.mockClear();
    await swipe(screen.getByText("Gym 0"), -100, false);
    expect(strip().style.transform).toBe("translateX(-100px)");
    expect(open()).toEqual(["/gym"]);
    expect(built).not.toHaveBeenCalled();
    await act(async () => void fireEvent.touchEnd(screen.getByText("Gym 0"), { ...at(400), touches: [] }));
    expect(open()).toEqual(["/nutrition"]);
    expect(router.state.location.pathname).toBe("/nutrition");
    expect(built).not.toHaveBeenCalledWith("Food");
    expect(out()).toEqual(["/gym -100%", "/nutrition 0%", "/insights 100%"]);
    // A transform left behind would pin a sheet to the page instead of the screen.
    expect(strip().style.transform).toBe("");
  });

  it("stays on the page after a short, slow drag", async () => {
    const { strip, open } = await renderApp("/gym");
    await swipe(screen.getByText("Gym 0"), -40);
    expect(open()).toEqual(["/gym"]);
    expect(strip().style.transform).toBe("");
  });

  it("starts on a box not in use, but leaves one being typed in alone", async () => {
    const { open } = await renderApp("/");
    const box = screen.getByLabelText("Box");
    act(() => box.focus());
    await swipe(box, -100);
    expect(open()).toEqual(["/"]);
    act(() => box.blur());
    await swipe(box, -100);
    expect(open()).toEqual(["/weight"]);
  });

  it("builds a page afresh once it has been left", async () => {
    const { wait } = await renderApp("/gym");
    fireEvent.click(screen.getByText("Gym 0"));
    expect(screen.getByText("Gym 1")).toBeInTheDocument();
    await swipe(screen.getByText("Gym 1"), -100);
    await wait(100);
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
