import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RouterProvider, createMemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { AboutPage } from "../src/pages/AboutPage";
import { routes } from "../src/routes";
import { Button } from "../src/components/ui/Button";
import { AuthProvider } from "../src/auth/AuthProvider";
import { saveUser } from "../src/auth/savedUser";
import * as apiModule from "../src/lib/api";
import { ApiError } from "../src/lib/api";

const USER = { id: "u1", email: "you@example.com" };
const DEMO = { id: "d", email: "demo@demo.invalid" };

/** By path, never by call order (CLAUDE.md). `me` is the session check's answer. */
function mockApi(opts: { me?: unknown; demo?: ApiError } = {}) {
  let me: unknown = opts.me ?? new ApiError(401, "Not authenticated");
  const calls: string[] = [];
  vi.spyOn(apiModule, "api").mockImplementation(async (path: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    calls.push(`${method} ${path}`);
    if (method === "GET" && path === "/api/auth/me") {
      if (me instanceof Error) throw me;
      return (await me) as never;
    }
    if (method === "POST" && path === "/api/auth/demo") {
      if (opts.demo) throw opts.demo;
      me = DEMO;
      return undefined as never;
    }
    throw new Error(`unmocked path: ${method} ${path}`);
  });
  return calls;
}

const providers = (children: ReactNode) => (
  <QueryClientProvider client={new QueryClient()}>
    <AuthProvider>{children}</AuthProvider>
  </QueryClientProvider>
);

function renderPage() {
  const router = createMemoryRouter(
    [
      { path: "/about", element: <AboutPage /> },
      { path: "/", element: <p>home</p> },
    ],
    { initialEntries: ["/about"] },
  );
  render(providers(<RouterProvider router={router} />));
  return router;
}

/** The real route table: a public page must sit outside ProtectedRoute. */
function renderRoutes(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(providers(<RouterProvider router={router} />));
  return router;
}

const whitePills = () => document.querySelectorAll(".bg-accent").length;
const never = new Promise<never>(() => {});

// jsdom has no scrolling; the page scrolls to the top on mount.
beforeEach(() => {
  // Whoever a test signed in is remembered, and the next one would open as them.
  window.localStorage.clear();
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

// The public project page.
describe("AboutPage", () => {
  it("opens for a signed-out visitor with no API call but the session check", async () => {
    const calls = mockApi();
    const router = renderRoutes("/about");
    expect(await screen.findByRole("button", { name: "Try the demo" })).toBeInTheDocument();
    // The path, not just the button: /login has a "Try the demo" too.
    expect(router.state.location.pathname).toBe("/about");
    expect(screen.getByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    expect(calls).toEqual(["GET /api/auth/me"]);
  });

  it("offers the demo and sign-in when signed out", async () => {
    mockApi();
    renderPage();
    expect(await screen.findByRole("button", { name: "Try the demo" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
    expect(whitePills()).toBe(1);
    expect(screen.queryByRole("link", { name: "Open the app" })).toBeNull();
  });

  it("offers the app when signed in", async () => {
    mockApi({ me: USER });
    renderPage();
    expect(await screen.findByRole("link", { name: "Open the app" })).toHaveAttribute("href", "/");
    expect(whitePills()).toBe(1);
    expect(screen.queryByRole("button", { name: "Try the demo" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
  });

  // A signed-in visitor on a slow check must not see the demo flash first.
  it("shows no actions while the session is being checked", async () => {
    mockApi({ me: never });
    renderPage();
    expect(screen.getByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    // Something is coming: a quiet spinner in the row the actions will take.
    expect(screen.getByRole("status", { name: "Checking your session" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try the demo" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Open the app" })).toBeNull();
  });

  it("offers the app at once to whoever was signed in here last, while the session is checked", () => {
    saveUser({ ...USER, demo: false });
    mockApi({ me: never });
    renderPage();
    expect(screen.getByRole("link", { name: "Open the app" })).toBeInTheDocument();
    expect(screen.queryByRole("status", { name: "Checking your session" })).toBeNull();
  });

  it("still offers the demo when the session check fails", async () => {
    mockApi({ me: new ApiError(500, "boom") });
    renderPage();
    expect(await screen.findByRole("button", { name: "Try the demo" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toBeInTheDocument();
  });

  it("enters the demo and opens the app", async () => {
    const calls = mockApi();
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Try the demo" }));
    expect(await screen.findByText("home")).toBeInTheDocument();
    expect(calls).toContain("POST /api/auth/demo");
  });

  // Newer browsers return a promise from scrollTo, and React calls whatever an effect returns on the way out.
  it("can be left in a browser whose scrollTo returns a promise", async () => {
    vi.mocked(window.scrollTo).mockImplementation((() => Promise.resolve()) as unknown as typeof window.scrollTo);
    mockApi();
    const router = renderRoutes("/about");
    await userEvent.click(await screen.findByRole("link", { name: "Sign in" }));
    expect(await screen.findByLabelText("Email")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/login");
    expect(screen.queryByText(/This screen failed to load/)).toBeNull();
  });

  // Pushed, so Back returns here, now offering the app.
  it("comes back to the page, signed in, on Back", async () => {
    mockApi();
    const router = renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Try the demo" }));
    await screen.findByText("home");
    await router.navigate(-1);
    expect(await screen.findByRole("link", { name: "Open the app" })).toBeInTheDocument();
  });

  // Drawn with Button's own look, so a change to Button can't leave them behind.
  it("draws its link pills with Button's look", async () => {
    mockApi();
    renderPage();
    const signIn = await screen.findByRole("link", { name: "Sign in" });
    const { container } = render(<Button variant="ghost">x</Button>);
    expect(signIn.className).toBe(container.querySelector("button")!.className);
  });

  it("says so when the demo can't be opened", async () => {
    mockApi({ demo: new ApiError(503, "The demo is unavailable") });
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Try the demo" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The demo is unavailable");
    expect(screen.getByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
  });

  // The login page's link is last on it, and a navigation keeps the scroll.
  it("opens at the top of the page", async () => {
    mockApi();
    renderPage();
    await screen.findByRole("button", { name: "Try the demo" });
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
  });

  it("says what the page should say", async () => {
    mockApi();
    renderPage();
    await screen.findByRole("button", { name: "Try the demo" });
    const copy = [
      "A personal tracker for training, body weight, food and habits: my own single-user app, rebuilt as a full-stack, multi-user web app.",
      "What it does",
      "Logs gym sessions set by set, and suggests the next set from your history",
      "Tracks body weight with a trend line and a projected goal date",
      "Logs food by search or barcode against calorie and protein targets",
      "Reviews each week, and keeps daily habits",
      "Built with",
      "Worth a look",
      "Every query is scoped to its user, with an ownership test per table",
      "Works offline from a per-user cache; a failed save says so instead of vanishing",
      "The demo is kept read-only by the server, not just the buttons",
      "Dates stay as plain strings end to end, so daylight saving can't shift a day",
      "How it was built",
      "Designed and directed by me, built with Claude Code as an AI pair programmer. Every change started as a written spec, was built test-first and reviewed before merging.",
    ];
    const page = document.body.textContent!;
    for (const text of copy) expect(page).toContain(text);
    // A word broken at its hyphen left "ins" on a line of its own.
    for (const word of ["single-user", "full-stack,", "weigh-ins", "test-first"]) expect(screen.getByText(word)).toHaveClass("whitespace-nowrap");
    // Seven names, grouped; Vitest is left out because they are the stack a visitor would recognise.
    const chips = ["TypeScript", "React 19", "TanStack Query", "Tailwind 4", "Node, Express", "PostgreSQL, Supabase", "Vercel"];
    expect(chips.map((c) => screen.getAllByText(c).length)).toEqual(chips.map(() => 1));
    expect(screen.queryByText("Vitest")).toBeNull();
  });
});
