import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, waitFor } from "@testing-library/react";
import { Outlet, RouterProvider, createMemoryRouter, type RouteObject } from "react-router-dom";
import { routes } from "../src/routes";
import { TitledOutlet } from "../src/layout/TitledOutlet";
import { Announcer } from "../src/components/ui/Announcer";

vi.mock("@/auth/AuthProvider", () => ({
  useAuth: () => ({ user: null, loading: false, logout: vi.fn() }),
}));

/** The real table with every page emptied: only the root, which names the tab, is under test. */
const emptied = (table: RouteObject[]): RouteObject[] =>
  table.map((r) => ({
    ...r,
    element: r.children ? (r.errorElement ? r.element : <Outlet />) : null,
    ...(r.children && { children: emptied(r.children) }),
  })) as RouteObject[];

const TITLES: Record<string, string> = {
  "/": "Dashboard",
  "/weight": "Weight · Dashboard",
  "/gym": "Gym · Dashboard",
  "/nutrition": "Food · Dashboard",
  "/insights": "Insights · Dashboard",
  "/habits": "Habits · Dashboard",
  "/settings": "Settings · Dashboard",
  "/login": "Sign in · Dashboard",
  "/register": "Create an account · Dashboard",
  "/forgot-password": "Reset your password · Dashboard",
  "/reset-password": "Choose a new password · Dashboard",
  "/about": "About · Dashboard",
  "/no-such-page": "Page not found · Dashboard",
};

beforeEach(() => {
  document.title = "";
});

describe("the tab's title", () => {
  it.each(Object.entries(TITLES))("%s is %s", async (path, title) => {
    render(<RouterProvider router={createMemoryRouter(emptied(routes), { initialEntries: [path] })} />);
    await waitFor(() => expect(document.title).toBe(title));
  });

  it("covers every route, so a new page can't go unnamed", () => {
    const paths = (table: RouteObject[]): string[] => table.flatMap((r) => [...(r.path ? [r.path] : []), ...paths(r.children ?? [])]);
    expect(routes[0]!.element).toEqual(<TitledOutlet />);
    expect(paths(routes).filter((p) => p !== "*" && !(p in TITLES))).toEqual([]);
  });

  // Following a link changes the whole page without a word of it.
  it("says a new page's name, but not the first one's, nor one that has the focus and says its own", async () => {
    const router = createMemoryRouter(emptied(routes), { initialEntries: ["/weight"] });
    render(
      <>
        <RouterProvider router={router} />
        <Announcer />
        <div data-page tabIndex={-1} />
      </>,
    );
    const said = document.querySelector("#announcer")!;
    const go = async (to: string) => {
      await act(async () => router.navigate(to));
      await act(() => new Promise((done) => setTimeout(done, 80)));
      return said.textContent;
    };
    expect(await go("/weight")).toBe("");
    expect(await go("/gym")).toBe("Gym");
    expect(await go("/")).toBe("Home");
    document.querySelector<HTMLElement>("[data-page]")!.focus();
    expect(await go("/habits")).toBe("Home");
  });

  it("follows a navigation, and Home drops the page's name", async () => {
    const router = createMemoryRouter(emptied(routes), { initialEntries: ["/weight"] });
    render(<RouterProvider router={router} />);
    await waitFor(() => expect(document.title).toBe("Weight · Dashboard"));
    await act(async () => router.navigate("/"));
    expect(document.title).toBe("Dashboard");
  });
});
