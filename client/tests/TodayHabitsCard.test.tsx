import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { mondayOf, shiftISO, toLocalISO, type HabitSummary, type TimeOff } from "@dashboard/shared";
import { createQueryClient } from "../src/lib/queryClient";
import { TodayHabitsCard } from "../src/features/habits/TodayHabitsCard";
import * as apiModule from "../src/lib/api";
import { ApiError } from "../src/lib/api";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }),
}));

const today = toLocalISO();
const habit = (over: Partial<HabitSummary>): HabitSummary => ({
  id: "h1", user_id: "u1", name: "Skincare", emoji: "🫧", per_week: null, sort_order: 1, created_at: "", created: "", streak: 0, recent: [], ...over,
});

/** By method and path. `lists` answers the GETs in turn; the last one repeats. */
function mockApi(lists: (() => Promise<HabitSummary[]>)[], write: (key: string) => Promise<unknown> = async () => undefined, off: TimeOff[] = []) {
  const calls: string[] = [];
  let n = 0;
  vi.spyOn(apiModule, "api").mockImplementation(async (path: string, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${path}`;
    calls.push(key);
    if (key === "GET /api/time-off") return off as never;
    if (key.startsWith("GET /api/habits")) return (await lists[Math.min(n++, lists.length - 1)]!()) as never;
    if (key.startsWith("PUT /api/habits/") || key.startsWith("DELETE /api/habits/")) return (await write(key)) as never;
    throw new Error(`unexpected ${key}`);
  });
  return calls;
}

/** The app's client (it carries the offline rule), without the query retry. */
function client(): QueryClient {
  const qc = createQueryClient();
  const d = qc.getDefaultOptions();
  qc.setDefaultOptions({ ...d, queries: { ...d.queries, retry: false } });
  return qc;
}

function renderCard(qc = client()) {
  return { qc, ...render(<QueryClientProvider client={qc}><MemoryRouter><TodayHabitsCard /></MemoryRouter></QueryClientProvider>) };
}

afterEach(() => vi.restoreAllMocks());

describe("TodayHabitsCard", () => {
  it("lists today's habits with their streaks", async () => {
    mockApi([async () => [
      habit({ streak: 3, recent: [shiftISO(today, -1)] }),
      habit({ id: "h2", name: "Put on retainer", emoji: null, sort_order: 2 }),
    ]]);
    renderCard();
    expect(await screen.findByText("3-day streak")).toBeInTheDocument();
    // The other has none, and says nothing about it.
    expect(screen.getAllByText(/streak/)).toHaveLength(1);
    expect(screen.getByRole("region", { name: "Today's habits" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Skincare" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Put on retainer" })).toBeInTheDocument();
  });

  // The name says which habit, and pressed says whether it is done: a name that flips as well says it twice.
  it("names a button by its habit, ticked or not", async () => {
    mockApi([async () => [habit({ recent: [today] }), habit({ id: "h2", name: "Read", sort_order: 2 })]]);
    renderCard();
    expect(await screen.findByRole("button", { name: "Skincare" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Read" })).toHaveAttribute("aria-pressed", "false");
  });

  it("ticks only a done habit", async () => {
    mockApi([async () => [habit({ recent: [today] }), habit({ id: "h2", name: "Read", sort_order: 2 })]]);
    renderCard();
    expect((await screen.findByRole("button", { name: "Skincare" })).querySelector("svg")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Read" }).querySelector("svg")).toBeNull();
  });

  // The visible heading and its link to Habits are gone on purpose (Habits is always in the menu).
  // The section keeps its name for screen readers, and holds the habits but no link.
  it("is named Today's habits for screen readers, and holds no link", async () => {
    mockApi([async () => [habit({})]]);
    renderCard();
    const section = await screen.findByRole("region", { name: "Today's habits" });
    expect(within(section).getByRole("button", { name: "Skincare" })).toBeInTheDocument();
    expect(within(section).queryByRole("link")).toBeNull();
  });

  it("shows a weekly habit's count until the week is met, then its streak in weeks", async () => {
    mockApi([async () => [habit({ per_week: 1, streak: 2 })]], () => new Promise(() => {}));
    renderCard();
    expect(await screen.findByText("0 of 1 this week")).toBeInTheDocument();
    expect(screen.queryByText(/streak/)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Skincare" }));
    expect(await screen.findByText("3-week streak")).toBeInTheDocument();
    expect(screen.queryByText(/this week/)).toBeNull();
  });

  it("marks today done at once, before the server answers", async () => {
    const calls = mockApi([async () => [habit({ streak: 2, recent: [shiftISO(today, -1)] })]], () => new Promise(() => {}));
    renderCard();
    await userEvent.click(await screen.findByRole("button", { name: "Skincare" }));
    expect(await screen.findByRole("button", { name: "Skincare" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("3-day streak")).toBeInTheDocument();
    expect(calls).toContain(`PUT /api/habits/h1/days/${today}`);
  });

  // The refetch after the failure never answers, so only the rollback can put the tick back.
  it("puts the tick back when saving fails", async () => {
    mockApi(
      [async () => [habit({})], () => new Promise(() => {})],
      async () => {
        throw new ApiError(500, "boom");
      },
    );
    renderCard();
    await userEvent.click(await screen.findByRole("button", { name: "Skincare" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Skincare" })).toHaveAttribute("aria-pressed", "false"),
    );
  });

  // Each rollback once restored its own whole snapshot, so the second failure brought back the first tick.
  it("keeps a failed tick off when a second tick fails after it", async () => {
    const fail: Record<string, () => void> = {};
    mockApi(
      [async () => [habit({}), habit({ id: "h2", name: "Put on retainer", sort_order: 2 })], () => new Promise(() => {})],
      (key) =>
        new Promise((_, reject) => {
          fail[key.includes("/h1/") ? "a" : "b"] = () => reject(new ApiError(500, "boom"));
        }),
    );
    const { qc } = renderCard();
    await userEvent.click(await screen.findByRole("button", { name: "Skincare" }));
    await userEvent.click(screen.getByRole("button", { name: "Put on retainer" }));
    await waitFor(() => expect(fail.a && fail.b).toBeTruthy());
    fail.a!();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Skincare" })).toHaveAttribute("aria-pressed", "false"),
    );
    // The first rollback leaves the second tick, still in flight, alone.
    expect(screen.getByRole("button", { name: "Put on retainer" })).toHaveAttribute("aria-pressed", "true");
    fail.b!();
    await waitFor(() => expect(qc.isMutating()).toBe(0));
    expect(screen.getByRole("button", { name: "Skincare" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Put on retainer" })).toHaveAttribute("aria-pressed", "false");
  });

  // The requests hang until both taps are in, as on wifi with no internet.
  it("keeps a day undone when a tick and its untick both fail", async () => {
    const fail: (() => void)[] = [];
    mockApi(
      [async () => [habit({})], () => new Promise(() => {})],
      () => new Promise((_, reject) => fail.push(() => reject(new ApiError(500, "boom")))),
    );
    const { qc } = renderCard();
    await userEvent.click(await screen.findByRole("button", { name: "Skincare" }));
    await userEvent.click(await screen.findByRole("button", { name: "Skincare" }));
    await waitFor(() => expect(fail).toHaveLength(2));
    fail[0]!();
    await waitFor(() => expect(qc.isMutating()).toBe(1));
    fail[1]!();
    await waitFor(() => expect(qc.isMutating()).toBe(0));
    expect(await screen.findByRole("button", { name: "Skincare" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByText(/streak/)?.textContent ?? "0-day streak").toBe("0-day streak");
  });

  // The untick fails first, while the tick it undid is still on its way and then lands.
  it("keeps what the server took when only the later write fails", async () => {
    const answer: { ok: () => void; no: () => void }[] = [];
    mockApi(
      [async () => [habit({})], () => new Promise(() => {})],
      () => new Promise((ok, no) => answer.push({ ok: () => ok(undefined), no: () => no(new ApiError(500, "boom")) })),
    );
    const { qc } = renderCard();
    await userEvent.click(await screen.findByRole("button", { name: "Skincare" }));
    await userEvent.click(await screen.findByRole("button", { name: "Skincare" }));
    await waitFor(() => expect(answer).toHaveLength(2));
    answer[1]!.no();
    await waitFor(() => expect(qc.isMutating()).toBe(1));
    answer[0]!.ok();
    await waitFor(() => expect(qc.isMutating()).toBe(0));
    expect(await screen.findByRole("button", { name: "Skincare" })).toHaveAttribute("aria-pressed", "true");
  });

  const spell = (start_date: string, end_date: string): TimeOff => ({ id: "off1", user_id: "u1", start_date, end_date, reason: null, created_at: "" });

  it("asks a weekly habit for no more days than the week has left after time off", async () => {
    const monday = mondayOf(today);
    // Off all week but its Monday.
    mockApi([async () => [habit({ per_week: 3 })]], undefined, [spell(shiftISO(monday, 1), shiftISO(monday, 6))]);
    renderCard();
    expect(await screen.findByText("0 of 1 this week")).toBeInTheDocument();
  });

  it("says a week wholly off is off", async () => {
    const monday = mondayOf(today);
    mockApi([async () => [habit({ per_week: 3 })]], undefined, [spell(monday, shiftISO(monday, 6))]);
    renderCard();
    expect(await screen.findByText("Off this week")).toBeInTheDocument();
    expect(screen.queryByText(/of 0/)).toBeNull();
  });

  // A failed time-off read must not be asked for again and again as the card comes and goes.
  it("shows the plain weekly target when time off can't be read", async () => {
    mockApi([async () => [habit({ per_week: 3 })]]);
    const base = vi.mocked(apiModule.api).getMockImplementation()!;
    vi.mocked(apiModule.api).mockImplementation(async (path: string, init?: RequestInit) => {
      if (path === "/api/time-off") throw new ApiError(500, "boom");
      return base(path, init);
    });
    renderCard();
    expect(await screen.findByText("0 of 3 this week")).toBeInTheDocument();
  });

  it("isn't shown to someone with no habits", async () => {
    mockApi([async () => []]);
    const { qc, container } = renderCard();
    await waitFor(() => expect(qc.getQueryCache().findAll({ queryKey: ["habits"] })[0]?.state.status).toBe("success"));
    expect(container).toBeEmptyDOMElement();
  });

  // Characterisation: pending and "no habits" both render nothing today.
  it("renders nothing while loading", async () => {
    const calls = mockApi([() => new Promise(() => {})]);
    const { container } = renderCard();
    await waitFor(() => expect(calls).toContain(`GET /api/habits?today=${today}`));
    expect(container).toBeEmptyDOMElement();
  });

  it("says so when the habits can't load, and offers a retry", async () => {
    mockApi([async () => {
      throw new ApiError(500, "boom");
    }]);
    renderCard();
    expect(await screen.findByText("Couldn't load your habits")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});
