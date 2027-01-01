import { lazy, useLayoutEffect, type ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { Link, RouterProvider, createMemoryRouter } from "react-router-dom";
import { AppLayout } from "../src/layout/AppLayout";
import { keepFocus } from "../src/lib/keepFocus";
import { createQueryClient } from "../src/lib/queryClient";
import * as apiModule from "../src/lib/api";
import { StandInLand } from "../src/land/LandProvider";
import { PlaceName } from "../src/land/PlaceName";
import { drawLetters, type NameLines } from "../src/land/draw";

vi.mock("../src/land/draw", async (real) => ({
  ...(await real<typeof import("../src/land/draw")>()),
  drawLetters: vi.fn(() => drawn()),
}));
const drawn = (over: Partial<NameLines> = {}): NameLines => ({ url: "blob:name", h: 10, top: 0, picture: new Image(), made: Promise.resolve(), ...over });

vi.mock("@/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u1", email: "a@b.com", demo: false }, loading: false, logout: vi.fn() }),
}));
// Only the change of page is tested, so every read is refused.
beforeEach(() => void vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => Promise.reject(new Error(`unmocked path: ${path}`))));
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const page = (name: string) => () => <h1>{name} page</h1>;
const PAGES = {
  "/": page("Home"),
  "/weight": page("Weight"),
  "/gym": page("Gym"),
  "/nutrition": page("Food"),
  "/insights": page("Insights"),
  "/habits": page("Habits"),
  "/settings": page("Settings"),
};

describe("a page change", () => {
  /** Weight never finishes loading until `arrive` is called, as on a slow connection. */
  function renderApp(over: Partial<typeof PAGES> = {}) {
    let arrive = () => {};
    const Weight = lazy(() => new Promise<{ default: () => ReactElement }>((done) => (arrive = () => done({ default: () => <h1>Weight page</h1> }))));
    const pages = { ...PAGES, "/weight": Weight, ...over };
    const router = createMemoryRouter([{ element: <AppLayout pages={pages} />, children: Object.keys(pages).map((path) => ({ path, element: null })) }], { initialEntries: ["/"] });
    const { container } = render(
      <QueryClientProvider client={createQueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    const menu = container.querySelector<HTMLElement>("nav.lg\\:hidden")!;
    const tap = (name: string, how = {}) => act(async () => void fireEvent.click(within(menu).getByRole("link", { name }), how));
    return { tap, router, menu, arrive: () => act(async () => arrive()), going: () => [...menu.querySelectorAll("[data-going]")].map((e) => e.textContent) };
  }
  const shown = (text: string) => {
    const el = screen.queryByText(text);
    return !!el && !el.closest("[inert]");
  };

  it("changes the menu and the page at the tap, and fills the page in when it is built", async () => {
    const { tap, arrive, going, router } = renderApp();
    expect(shown("Home page")).toBe(true);
    await tap("Weight");
    expect(going()).toEqual(["Weight"]);
    expect(shown("Home page")).toBe(false);
    expect(screen.getByRole("status", { name: "Loading" })).toBeInTheDocument();

    await arrive();
    await waitFor(() => expect(shown("Weight page")).toBe(true));
    expect(screen.queryByRole("status", { name: "Loading" })).toBeNull();

    // The address decides again: a link inside a page changes it with no tap on the menu.
    await act(() => router.navigate("/"));
    expect(going()).toEqual(["Home"]);
    expect(shown("Home page")).toBe(true);
  });

  const desktop = () => void vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} }));

  it("on a desktop keeps the old page up until the new one is built", async () => {
    desktop();
    const { tap, arrive, going } = renderApp();
    await tap("Weight");
    expect(going()).toEqual(["Weight"]);
    expect(shown("Home page")).toBe(true);
    await arrive();
    await waitFor(() => expect(shown("Weight page")).toBe(true));
  });

  // The link goes with its page. Left to the browser, the next Tab started from the menu again.
  it.each(["phone", "desktop"])("gives the focus of a link in a page to the page it led to, on a %s", async (screenIs) => {
    if (screenIs === "desktop") desktop();
    onTestFinished(keepFocus());
    renderApp({ "/": () => <h1><Link to="/gym">To Gym</Link></h1> });
    const link = screen.getByRole("link", { name: "To Gym" });
    link.focus();
    await act(async () => void fireEvent.click(link));
    await waitFor(() => expect(shown("Gym page")).toBe(true));
    expect(screen.getByRole("group", { name: "Gym" })).toHaveFocus();
  });

  it("leaves the focus on the menu when it was pressed there", async () => {
    onTestFinished(keepFocus());
    const { tap, menu } = renderApp();
    within(menu).getByRole("link", { name: "Gym" }).focus();
    await tap("Gym");
    await waitFor(() => expect(shown("Gym page")).toBe(true));
    expect(within(menu).getByRole("link", { name: "Gym" })).toHaveFocus();
  });

  it("goes to the last page tapped when two are tapped quickly", async () => {
    const { tap, going } = renderApp();
    await tap("Weight");
    await tap("Gym");
    await waitFor(() => expect(shown("Gym page")).toBe(true));
    expect(going()).toEqual(["Gym"]);
  });

  it("shows the old page again after Back before the new one arrived", async () => {
    const { tap, router, going } = renderApp();
    await tap("Weight");
    await act(async () => {
      window.dispatchEvent(new PopStateEvent("popstate"));
      await router.navigate(-1);
    });
    expect(going()).toEqual(["Home"]);
    expect(shown("Home page")).toBe(true);
  });

  it("stays put when the tap opens another tab, or is on the page already open", async () => {
    const { tap, going } = renderApp();
    await tap("Weight", { ctrlKey: true });
    await tap("Home");
    expect(going()).toEqual(["Home"]);
    expect(shown("Home page")).toBe(true);
  });

  it("asks for the other pages' figures once the open page has had time to load", async () => {
    vi.useFakeTimers();
    const asked = () => vi.mocked(apiModule.api).mock.calls.map(([path]) => path.split("?")[0]);
    renderApp();
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(asked()).not.toContain("/api/insights/records");
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(asked()).toEqual(expect.arrayContaining(["/api/insights/records", "/api/insights/review", "/api/nutrition/days", "/api/profile"]));
    vi.useRealTimers();
  });

  describe("the page's name", () => {
    beforeEach(() => vi.mocked(drawLetters).mockReset().mockReturnValue(drawn()));

    it("is drawn once, and the other names are drawn ahead", () => {
      vi.useFakeTimers();
      const view = { w: 390, h: 780 };
      const name = (index: number, label: string) => (
        <StandInLand>
          <PlaceName key={label} name={label} index={index} view={view} wide={false} />
        </StandInLand>
      );
      const { rerender, container } = render(name(0, "Home"));
      expect(drawLetters).toHaveBeenCalledTimes(1);
      expect(container.innerHTML).toContain("blob:name");
      // The name is solid in high contrast, and there this layer would paint its letters over again.
      expect(container.querySelector(".bg-clip-text")).toHaveClass("forced-colors:hidden");
      vi.advanceTimersByTime(5000);
      expect(drawLetters).toHaveBeenCalledTimes(7);
      rerender(name(2, "Gym"));
      rerender(name(0, "Home"));
      expect(drawLetters).toHaveBeenCalledTimes(7);
      vi.useRealTimers();
    });

    // It took a quarter of the screen, and the page's one button was under the menu.
    it("is half as high on a phone on its side", () => {
      const sizeIn = (view: { w: number; h: number }) =>
        parseFloat(render(<StandInLand><PlaceName name="Gym" index={2} view={view} wide={false} /></StandInLand>).container.querySelector<HTMLElement>("[style*=font-size]")!.style.fontSize);
      expect([sizeIn({ w: 852, h: 393 }), sizeIn({ w: 844, h: 1180 })]).toEqual([52, 104]);
    });

    // About stayed hollow in Safari, which had the picture ready before the effect looked for it.
    it("is filled in when the picture is made just after the name is drawn", async () => {
      const lines = drawn({ url: null, made: Promise.resolve() });
      vi.mocked(drawLetters).mockReturnValue(lines);
      const Made = () => {
        useLayoutEffect(() => void (lines.url = "blob:soon"));
        return null;
      };
      const { container } = render(
        <StandInLand>
          <PlaceName name="Home" index={0} view={{ w: 392, h: 780 }} wide={false} />
          <Made />
        </StandInLand>,
      );
      await act(async () => {});
      expect(container.innerHTML).toContain("blob:soon");
    });

    it("stands in outline until its picture is made, and is filled in then", async () => {
      let done = () => {};
      const lines = drawn({ url: null, made: new Promise((yes) => (done = yes)) });
      vi.mocked(drawLetters).mockReturnValue(lines);
      const { container } = render(
        <StandInLand>
          <PlaceName name="Home" index={0} view={{ w: 391, h: 780 }} wide={false} />
        </StandInLand>,
      );
      expect(container.querySelectorAll(".cut-edge")).toHaveLength(4);
      expect(container.querySelector(".bg-clip-text")).toBeNull();
      lines.url = "blob:late";
      await act(async () => done());
      expect(container.querySelectorAll(".bg-clip-text")).toHaveLength(4);
      expect(container.innerHTML).toContain("blob:late");
    });
  });
});
