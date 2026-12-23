import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { Link, RouterProvider, createBrowserRouter, createMemoryRouter, useNavigate, type RouteObject } from "react-router-dom";
import { AppLayout } from "../src/layout/AppLayout";
import { Sheet } from "../src/components/ui/Sheet";
import { anySheetOpen } from "../src/lib/openSheets";
import { createQueryClient } from "../src/lib/queryClient";
import { useOpenParam } from "../src/hooks/useOpenParam";
import * as apiModule from "../src/lib/api";

vi.mock("@/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u1", email: "a@b.com", demo: false }, loading: false, logout: vi.fn() }),
}));

// The layout reads figures for the trail, so every query gets an answer by path. These tests check
// only Back, so a path nobody mocked is refused, which the figures show as a failed read and nothing more.
beforeEach(() => {
  vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
    throw new Error(`unmocked path: ${path}`);
  });
});

/** A page with two sheets, as the real ones mount several at once. */
function Page() {
  const [first, setFirst] = useState(false);
  const [second, setSecond] = useState(false);
  const navigate = useNavigate();
  useOpenParam("split", () => setFirst(true));
  return (
    <div>
      <h1>Page</h1>
      <button onClick={() => setFirst(true)}>open first</button>
      <Sheet open={first} onClose={() => setFirst(false)} title="First">
        <button onClick={() => setSecond(true)}>open second</button>
        <button onClick={() => setFirst(false)}>close first</button>
        <Link to="/other">link away</Link>
        <button
          onClick={() => {
            setFirst(false);
            void navigate("/other");
          }}
        >
          close and go
        </button>
      </Sheet>
      <Sheet open={second} onClose={() => setSecond(false)} title="Second">
        <p>second</p>
      </Sheet>
    </div>
  );
}

const TREE: RouteObject[] = [
  {
    element: <AppLayout />,
    children: [
      { path: "/", element: <h1>Start</h1> },
      { path: "/page", element: <Page /> },
      { path: "/other", element: <h1>Other</h1> },
    ],
  },
];

/** At /page, with / behind it in history. */
function renderApp(at = "/page") {
  const router = createMemoryRouter(TREE, { initialEntries: ["/", at], initialIndex: 1 });
  const { unmount } = render(
    <QueryClientProvider client={createQueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return Object.assign(router, { unmount });
}
const back = (router: { navigate: (n: number) => Promise<void> }) => act(async () => router.navigate(-1));
const gone = (name: string) => waitFor(() => expect(screen.queryByRole("dialog", { name })).toBeNull());

afterEach(() => {
  vi.restoreAllMocks();
  expect(anySheetOpen(), "a sheet was left on the list").toBe(false);
});

describe("Back with a sheet open", () => {
  it("closes the sheet and stays on the page, and the next Back leaves", async () => {
    const router = renderApp();
    await userEvent.click(screen.getByText("open first"));
    await back(router);
    await gone("First");
    expect(router.state.location.pathname).toBe("/page");

    await back(router);
    expect(router.state.location.pathname).toBe("/");
  });

  it("closes the sheet on top first", async () => {
    const router = renderApp();
    await userEvent.click(screen.getByText("open first"));
    await userEvent.click(screen.getByText("open second"));
    await back(router);
    await gone("Second");
    expect(screen.getByRole("dialog", { name: "First" })).toBeInTheDocument();
    await back(router);
    await gone("First");
    expect(router.state.location.pathname).toBe("/page");
  });

  it("closes the whole map", async () => {
    const router = renderApp();
    await userEvent.click(screen.getByRole("button", { name: "Whole map" }));
    expect(screen.getByRole("region", { name: "Whole map" })).toBeInTheDocument();
    await back(router);
    expect(screen.queryByRole("region", { name: "Whole map" })).toBeNull();
    // The corner button is back to offering the map, not closing it.
    expect(screen.getByRole("button", { name: "Whole map" })).toHaveAttribute("aria-expanded", "false");
    expect(router.state.location.pathname).toBe("/page");
  });

  it("leaves in one press after a sheet was closed by its own button", async () => {
    const router = renderApp();
    await userEvent.click(screen.getByText("open first"));
    await userEvent.click(screen.getByText("close first"));
    await back(router);
    expect(router.state.location.pathname).toBe("/");
  });

  it("holds up neither a link in a sheet nor a sheet that closes and navigates", async () => {
    for (const name of ["link away", "close and go"]) {
      const router = renderApp();
      await userEvent.click(screen.getByText("open first"));
      await userEvent.click(screen.getByText(name));
      expect(router.state.location.pathname, name).toBe("/other");
      // And Back from there returns, with nothing held open behind.
      await back(router);
      expect(router.state.location.pathname, name).toBe("/page");
      router.unmount();
    }
  });

  it("closes a sheet opened from the address, whose ?open= was replaced", async () => {
    const router = renderApp("/page?open=split");
    expect(await screen.findByRole("dialog", { name: "First" })).toBeInTheDocument();
    expect(router.state.location.search).toBe("");
    await back(router);
    await gone("First");
    expect(router.state.location.pathname).toBe("/page");
    await back(router);
    expect(router.state.location.pathname).toBe("/");
  });

  // The browser's own history, whose Back lands before the router can refuse it.
  it("puts the browser's address and place in history back", async () => {
    window.history.replaceState(null, "", "/");
    const router = createBrowserRouter(TREE);
    render(
      <QueryClientProvider client={createQueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    await act(async () => router.navigate("/page"));
    await userEvent.click(await screen.findByText("open first"));

    act(() => window.history.back());
    await gone("First");
    await waitFor(() => expect(window.location.pathname).toBe("/page"));
    expect((window.history.state as { idx: number }).idx).toBe(1);

    act(() => window.history.back());
    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    router.dispose();
  });
});
