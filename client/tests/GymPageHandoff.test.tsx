import { describe, it, expect, vi, afterEach } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryRouter, MemoryRouter, RouterProvider } from "react-router-dom";
import { GymPage } from "../src/features/gym/GymPage";
import { DEFAULT_SPLIT } from "@dashboard/shared";
import * as apiModule from "../src/lib/api";
import { prettyDate } from "../src/lib/dates";

vi.mock("@/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }),
}));

/** Mocks by path only, longest prefix first (`session-detail` before `session`). */
const ROUTES: [string, unknown][] = [
  ["/api/split", DEFAULT_SPLIT],
  ["/api/exercises", []],
  ["/api/workouts/session-detail", { sets: [], cardio: [] }],
  ["/api/workouts/sessions", [OLD_SESSION()]],
  ["/api/workouts/session", null],
  ["/api/workouts/sets", []],
  ["/api/workouts/last-times", {}],
  ["/api/workouts/progress", []],
  ["/api/workouts/day-names", ["Push"]],
  ["/api/workouts/exercise-names", []],
  ["/api/workouts/stats", []],
  ["/api/cardio", []],
];

function OLD_SESSION() {
  // A Push session (day_type 3) on a date that is not today.
  return {
    id: "old-1",
    user_id: "u1",
    date: "2026-05-20",
    day_type: 3,
    day_name: "Push",
    notes: null,
    created_at: "",
    lifts: 3,
    sets: 9,
    volume_kg: 0,
  };
}

function mockByPath() {
  vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
    const hit = ROUTES.find(([p]) => path.startsWith(p));
    if (!hit) throw new Error(`unmocked path: ${path}`);
    return hit[1] as never;
  });
}

function renderPage(state?: unknown) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const { container } = render(
    <MemoryRouter initialEntries={[{ pathname: "/gym", state }]}>
      <QueryClientProvider client={qc}>
        <GymPage />
      </QueryClientProvider>
    </MemoryRouter>,
  );
  // The visible date label is locale-formatted ("20 May" vs "May 20"), so assertions read the underlying input.
  const selectedDate = () =>
    (container.querySelector('input[type="date"]') as HTMLInputElement | null)?.value;
  return { selectedDate, container };
}


afterEach(() => vi.restoreAllMocks());

describe("GymPage sub-tabs and hand-off", () => {
  // They are what is being logged: over Stats or History they name a day nothing below is about.
  it("shows the date and the day over Log alone, and they are there again on the way back", async () => {
    mockByPath();
    const { container } = renderPage();
    expect(await screen.findByRole("button", { name: /^Training day/ })).toBeInTheDocument();
    for (const tab of ["Stats", "History", "Plates", "Muscles"]) {
      await userEvent.click(screen.getByRole("tab", { name: tab }));
      expect(screen.queryByRole("button", { name: /^Training day/ })).toBeNull();
      expect(container.querySelector('input[type="date"]')).toBeNull();
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Gym");
    }
    await userEvent.click(screen.getByRole("tab", { name: "Log" }));
    expect(screen.getByRole("button", { name: /^Training day/ })).toBeInTheDocument();
    expect(container.querySelector('input[type="date"]')).not.toBeNull();
  });

  it("Edit in Log jumps to the session's day AND date, then shows Log", async () => {
    mockByPath();
    const { selectedDate } = renderPage();

    await userEvent.click(await screen.findByRole("tab", { name: "History" }));
    await userEvent.click(await screen.findByText(prettyDate("2026-05-20")));
    await userEvent.click(await screen.findByRole("button", { name: /edit in log/i }));

    // Heading follows day_type 3 -> Push and the date follows the session, both from one jumpTo.
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Push"),
    );
    expect(selectedDate()).toBe("2026-05-20");
  });

  it("the hand-off survives a late lastLoggedDay resolving", async () => {
    // jumpTo latches, so the fallback cannot pull the user back to today's rotation slot.
    let resolveLastLogged!: (v: unknown) => void;
    const lastLoggedPromise = new Promise<unknown>((r) => {
      resolveLastLogged = r;
    });
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
      if (path.startsWith("/api/workouts/sessions?limit=1")) {
        return lastLoggedPromise as never;
      }
      const hit = ROUTES.find(([p]) => path.startsWith(p));
      if (!hit) throw new Error(`unmocked path: ${path}`);
      return hit[1] as never;
    });

    renderPage();
    await userEvent.click(await screen.findByRole("tab", { name: "History" }));
    await userEvent.click(await screen.findByText(prettyDate("2026-05-20")));
    await userEvent.click(await screen.findByRole("button", { name: /edit in log/i }));
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Push"),
    );

    // The slow query lands only now, naming a different day.
    resolveLastLogged([{ ...OLD_SESSION(), day_type: 1, day_name: "Legs" }]);

    // Still Push. The latch held.
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Push"),
    );
  });
});

describe("GymPage, sent to a lift", () => {
  it("opens Stats on the lift, and Close goes back to the overview", async () => {
    mockByPath();
    renderPage({ lift: "Lat Pulldown" });
    expect(await screen.findByRole("heading", { name: "Lat Pulldown" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Stats" })).toHaveAttribute("aria-selected", "true");
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Lat Pulldown" })).toBeNull());
    expect(screen.getByText(/your lifts will show here/)).toBeInTheDocument();
  });

  it("does so once: coming back to Stats finds the overview", async () => {
    mockByPath();
    renderPage({ lift: "Lat Pulldown" });
    await screen.findByRole("heading", { name: "Lat Pulldown" });
    await userEvent.click(screen.getByRole("tab", { name: "History" }));
    await userEvent.click(screen.getByRole("tab", { name: "Stats" }));
    expect(await screen.findByText(/your lifts will show here/)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Lat Pulldown" })).toBeNull();
  });

  // Back and a reload both bring the history entry's state with them.
  it("does not open on it again when Back returns to Gym", async () => {
    mockByPath();
    const router = createMemoryRouter(
      [{ path: "/gym", element: <GymPage /> }, { path: "/", element: <p>Home</p> }],
      { initialEntries: [{ pathname: "/gym", state: { lift: "Lat Pulldown" } }] },
    );
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    await screen.findByRole("heading", { name: "Lat Pulldown" });
    await act(() => router.navigate("/"));
    expect(screen.getByText("Home")).toBeInTheDocument();
    await act(() => router.navigate(-1));
    expect(await screen.findByRole("tab", { name: "Log" })).toHaveAttribute("aria-selected", "true");
  });

  it("opens on Log for any other state", async () => {
    mockByPath();
    renderPage({ lift: 3 });
    expect(await screen.findByRole("tab", { name: "Log" })).toHaveAttribute("aria-selected", "true");
  });
});
