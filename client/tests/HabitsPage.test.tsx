import { describe, it, expect, vi, afterEach } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { onlineManager, QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { shiftISO, toLocalISO, type HabitMonth, type HabitSummary } from "@dashboard/shared";
import { createQueryClient } from "../src/lib/queryClient";
import { HabitsPage } from "../src/features/habits/HabitsPage";
import * as apiModule from "../src/lib/api";
import { ApiError } from "../src/lib/api";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }),
}));

const today = toLocalISO();
const habit = (over: Partial<HabitSummary>): HabitSummary => ({
  id: "h1", user_id: "u1", name: "Skincare", emoji: "🫧", per_week: null, sort_order: 1, created_at: "", streak: 0, recent: [], ...over,
});

/** By method and path; every write answers at once. */
function mockApi(list: () => Promise<HabitSummary[]>, add?: () => Promise<unknown>) {
  const calls: { key: string; body?: unknown }[] = [];
  vi.spyOn(apiModule, "api").mockImplementation(async (path: string, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${path}`;
    calls.push({ key, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (key.startsWith("GET /api/habits")) return (await list()) as never;
    if (key === "POST /api/habits") return (add ? await add() : habit({ id: "new" })) as never;
    if (key.startsWith("POST /api/habits/reorder")) return undefined as never;
    if (/^(PUT|DELETE|PATCH) \/api\/habits\//.test(key)) return undefined as never;
    throw new Error(`unexpected ${key}`);
  });
  return calls;
}

function client(): QueryClient {
  const qc = createQueryClient();
  const d = qc.getDefaultOptions();
  qc.setDefaultOptions({ ...d, queries: { ...d.queries, retry: false } });
  return qc;
}
const renderPage = () => render(<QueryClientProvider client={client()}><HabitsPage /></QueryClientProvider>);
const keys = (calls: { key: string }[]) => calls.map((c) => c.key);

afterEach(() => vi.restoreAllMocks());

describe("HabitsPage", () => {
  // A plain title, as on Weight and Insights.
  it("is headed Habits", async () => {
    mockApi(async () => [habit({})]);
    renderPage();
    expect(await screen.findByRole("heading", { level: 1, name: "Habits" })).toBeInTheDocument();
    expect(screen.queryByText("Daily habits")).toBeNull();
  });

  it("lists the habits as rows, while editing too", async () => {
    mockApi(async () => [habit({}), habit({ id: "h2", name: "Put on retainer", sort_order: 2 })]);
    renderPage();
    const rows = async () => within(await screen.findByRole("list", { name: "Your habits" })).getAllByRole("listitem");
    expect(await rows()).toHaveLength(2);
    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(await rows()).toHaveLength(2);
  });

  it("toggles a day in the strip: PUT when it wasn't done, DELETE when it was", async () => {
    const yesterday = shiftISO(today, -1);
    const calls = mockApi(async () => [habit({ recent: [yesterday] })]);
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: `Skincare on ${today}` }));
    await userEvent.click(screen.getByRole("button", { name: `Skincare on ${yesterday}` }));
    await waitFor(() => expect(keys(calls)).toContain(`PUT /api/habits/h1/days/${today}`));
    expect(keys(calls)).toContain(`DELETE /api/habits/h1/days/${yesterday}`);
  });

  // Insights' weekly review counts the same days.
  it("refreshes the weekly review after a tick", async () => {
    mockApi(async () => [habit({})]);
    const qc = client();
    qc.setQueryData(["insightsReview", "u1", "2026-09-21"], {});
    render(<QueryClientProvider client={qc}><HabitsPage /></QueryClientProvider>);
    await userEvent.click(await screen.findByRole("button", { name: `Skincare on ${today}` }));
    await waitFor(() => expect(qc.getQueryState(["insightsReview", "u1", "2026-09-21"])?.isInvalidated).toBe(true));
  });

  it("offers a first habit when there are none, and sends the name trimmed", async () => {
    const calls = mockApi(async () => []);
    renderPage();
    expect(await screen.findByText("Your first habit")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    await userEvent.type(screen.getByRole("textbox", { name: "Habit name" }), "  Read  ");
    // Pasted, not typed: typing can split an emoji into its surrogate halves.
    await userEvent.click(screen.getByRole("textbox", { name: "Emoji (optional)" }));
    await userEvent.paste("📖");
    await userEvent.click(screen.getByRole("button", { name: "Add habit" }));
    await waitFor(() => expect(calls.find((c) => c.key === "POST /api/habits")?.body).toEqual({ name: "Read", emoji: "📖", per_week: null }));
  });

  it("adds a habit for some days a week", async () => {
    const calls = mockApi(async () => []);
    renderPage();
    await userEvent.type(await screen.findByRole("textbox", { name: "Habit name" }), "Run");
    const often = screen.getByRole("combobox", { name: "How often" });
    expect(within(often).getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Every day", "1 time a week", "2 times a week", "3 times a week", "4 times a week", "5 times a week", "6 times a week",
    ]);
    await userEvent.selectOptions(often, "3 times a week");
    await userEvent.click(screen.getByRole("button", { name: "Add habit" }));
    await waitFor(() => expect(calls.find((c) => c.key === "POST /api/habits")?.body).toEqual({ name: "Run", emoji: null, per_week: 3 }));
  });

  it("changes how often in the edit row, and back to every day", async () => {
    const calls = mockApi(async () => [habit({ per_week: 2 })]);
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Edit" }));
    const often = screen.getByRole("combobox", { name: "How often for Skincare" });
    expect(often).toHaveDisplayValue("2 times a week");
    await userEvent.selectOptions(often, "Every day");
    await waitFor(() => expect(calls.find((c) => c.key === "PATCH /api/habits/h1")?.body).toEqual({ per_week: null }));
  });

  // Five days are not five weeks, so the streak goes until the server has counted it again.
  it("shows a new how often at once, without the old streak, and puts both back when saving fails", async () => {
    let fail = () => {};
    let lists = 0;
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string, init?: RequestInit) => {
      if (init?.method === "PATCH") return new Promise((_, no) => { fail = () => no(new ApiError(500, "boom")); }) as never;
      // Only the first list answers, so the rollback alone can put it back.
      if (path.startsWith("/api/habits?")) return (lists++ ? new Promise(() => {}) : [habit({ streak: 5 })]) as never;
      throw new Error(`unexpected ${path}`);
    });
    renderPage();
    expect(await screen.findByText("5-day streak")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "How often for Skincare" }), "3 times a week");
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(await screen.findByText("0 of 3 this week")).toBeInTheDocument();
    expect(screen.queryByText(/streak/)).toBeNull();
    fail();
    expect(await screen.findByText("5-day streak")).toBeInTheDocument();
    expect(screen.queryByText(/this week/)).toBeNull();
  });

  it("asks before deleting, and deletes only on yes", async () => {
    const calls = mockApi(async () => [habit({})]);
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Edit" }));
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await userEvent.click(screen.getByRole("button", { name: "Delete Skincare" }));
    expect(confirm).toHaveBeenCalledWith("Delete Skincare and its history?");
    expect(keys(calls)).not.toContain("DELETE /api/habits/h1");
    confirm.mockReturnValue(true);
    await userEvent.click(screen.getByRole("button", { name: "Delete Skincare" }));
    await waitFor(() => expect(keys(calls)).toContain("DELETE /api/habits/h1"));
  });

  it("moves a habit and saves the whole order", async () => {
    const calls = mockApi(async () => [habit({}), habit({ id: "h2", name: "Put on retainer", sort_order: 2 })]);
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Edit" }));
    await userEvent.click(screen.getByRole("button", { name: "Move Put on retainer up" }));
    await waitFor(() =>
      expect(calls.find((c) => c.key === "POST /api/habits/reorder")?.body).toEqual({ ids: ["h2", "h1"] }),
    );
  });

  // Done once unmounted the rows and dropped an unsaved rename.
  it("keeps a rename when Done is tapped", async () => {
    const calls = mockApi(async () => [habit({})]);
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Edit" }));
    const field = screen.getByRole("textbox", { name: "Name for Skincare" });
    await userEvent.clear(field);
    await userEvent.type(field, "Skin care");
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() =>
      expect(calls.find((c) => c.key === "PATCH /api/habits/h1")?.body).toEqual({ name: "Skin care", emoji: "🫧" }),
    );
  });

  it("saves a rename on Enter", async () => {
    const calls = mockApi(async () => [habit({})]);
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Edit" }));
    const field = screen.getByRole("textbox", { name: "Name for Skincare" });
    await userEvent.clear(field);
    await userEvent.type(field, "Skin care{Enter}");
    await waitFor(() =>
      expect(calls.find((c) => c.key === "PATCH /api/habits/h1")?.body).toEqual({ name: "Skin care", emoji: "🫧" }),
    );
  });

  // A just-added habit has no server id yet, and any action on it failed with 'Validation failed'.
  it("holds a just-added habit's controls until the server has saved it", async () => {
    mockApi(async () => [], () => new Promise(() => {}));
    renderPage();
    await userEvent.type(await screen.findByRole("textbox", { name: "Habit name" }), "Read");
    await userEvent.click(screen.getByRole("button", { name: "Add habit" }));
    expect(await screen.findByRole("button", { name: `Read on ${today}` })).toBeDisabled();
  });

  it("doesn't reorder while a new habit is still saving", async () => {
    mockApi(async () => [habit({})], () => new Promise(() => {}));
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Edit" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Habit name" }), "Read");
    await userEvent.click(screen.getByRole("button", { name: "Add habit" }));
    expect(await screen.findByRole("button", { name: "Delete Read" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Move Skincare down" })).toBeDisabled();
  });

  it("stops offering the add form at 12", async () => {
    mockApi(async () => Array.from({ length: 12 }, (_, i) => habit({ id: `h${i}`, name: `Habit ${i}`, sort_order: i + 1 })));
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Edit" }));
    expect(screen.getByText("You can have up to 12 habits.")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Habit name" })).toBeNull();
  });

  it("says so when habits can't load, with a retry", async () => {
    mockApi(async () => {
      throw new ApiError(500, "boom");
    });
    renderPage();
    expect(await screen.findByText("Couldn't load your habits.")).toHaveClass("text-negative");
    // A plain underlined word, as on Insights: retrying is not the screen's one white action.
    const retry = screen.getByRole("button", { name: "Retry" });
    expect(retry).toHaveClass("underline");
    expect(retry).not.toHaveClass("bg-accent");
  });
});

describe("a habit's month", () => {
  /** Wednesday 14 October 2026 at local noon. */
  function freeze() {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 9, 14, 12));
  }
  afterEach(() => vi.useRealTimers());

  interface Routes { habit?: Partial<HabitSummary>; month?: (m: string) => Promise<HabitMonth>; tick?: () => Promise<unknown> }
  /** By method and path, longest prefix first. The list and the month answer once: only the optimistic write can move them. */
  function mockMonth({ habit: over = {}, month = async () => ({ days: ["2026-10-13"], best: 9, per_week: null }), tick = async () => undefined }: Routes = {}) {
    const calls: string[] = [];
    const answered = new Set<string>();
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string, init?: RequestInit) => {
      const key = `${init?.method ?? "GET"} ${path}`;
      calls.push(key);
      if (/^(PUT|DELETE) /.test(key)) return (await tick()) as never;
      const again = answered.has(key);
      answered.add(key);
      if (again) return new Promise(() => {}) as never;
      if (key.startsWith("GET /api/habits/h1/days?")) return (await month(new URL(path, "http://x").searchParams.get("month")!)) as never;
      if (key.startsWith("GET /api/habits?")) return [habit({ streak: 1, recent: ["2026-10-13"], ...over })] as never;
      throw new Error(`unexpected ${key}`);
    });
    return calls;
  }
  async function open() {
    await userEvent.click(await screen.findByRole("button", { name: /Skincare$/ }));
    return within(await screen.findByRole("dialog", { name: "🫧 Skincare" }));
  }

  it("opens from the habit's name on this month, Monday first, with both streaks", async () => {
    freeze();
    const calls = mockMonth();
    renderPage();
    const sheet = await open();
    const grid = within(await sheet.findByRole("group", { name: "October" }));
    expect(calls).toContain("GET /api/habits/h1/days?month=2026-10&today=2026-10-14");
    expect(grid.getAllByRole("button")).toHaveLength(31);
    // 1 October 2026 is a Thursday: the fourth column.
    expect(grid.getByRole("button", { name: "Thursday 1 October" })).toHaveStyle({ gridColumnStart: "4" });
    expect(grid.getByRole("button", { name: "Tuesday 13 October" })).toHaveAttribute("aria-pressed", "true");
    expect(grid.getByRole("button", { name: "Wednesday 14 October" })).toBeEnabled();
    expect(grid.getByRole("button", { name: "Thursday 15 October" })).toBeDisabled();
    expect(sheet.getByText("1-day streak · Best 9-day streak")).toBeInTheDocument();
  });

  it("steps back through the months, and never past this one", async () => {
    freeze();
    const calls = mockMonth({ month: async (m) => ({ days: m === "2026-09" ? ["2026-09-30"] : [], best: 1, per_week: null }) });
    renderPage();
    const sheet = await open();
    expect(sheet.getByRole("button", { name: "Next month" })).toBeDisabled();
    await userEvent.click(sheet.getByRole("button", { name: "Previous month" }));
    const grid = within(await sheet.findByRole("group", { name: "September" }));
    expect(grid.getByRole("button", { name: "Wednesday 30 September" })).toHaveAttribute("aria-pressed", "true");
    expect(calls).toContain("GET /api/habits/h1/days?month=2026-09&today=2026-10-14");
    await userEvent.click(sheet.getByRole("button", { name: "Next month" }));
    expect(await sheet.findByRole("group", { name: "October" })).toBeInTheDocument();
    expect(sheet.getByRole("button", { name: "Next month" })).toBeDisabled();
  });

  it("ticks a day in the month and the list behind it at once", async () => {
    freeze();
    const calls = mockMonth({ tick: () => new Promise(() => {}) });
    renderPage();
    const sheet = await open();
    await userEvent.click(await sheet.findByRole("button", { name: "Wednesday 14 October" }));
    await waitFor(() => expect(sheet.getByRole("button", { name: "Wednesday 14 October" })).toHaveAttribute("aria-pressed", "true"));
    expect(sheet.getByText("2-day streak · Best 9-day streak")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Skincare on 2026-10-14", hidden: true })).toHaveAttribute("aria-pressed", "true");
    // Older than the strip: the month alone shows it.
    await userEvent.click(sheet.getByRole("button", { name: "Friday 2 October" }));
    await waitFor(() => expect(sheet.getByRole("button", { name: "Friday 2 October" })).toHaveAttribute("aria-pressed", "true"));
    expect(calls).toEqual(expect.arrayContaining(["PUT /api/habits/h1/days/2026-10-14", "PUT /api/habits/h1/days/2026-10-02"]));
  });

  // The refetches never answer, so only the rollback can put both back.
  it("puts the day back in both when saving fails", async () => {
    freeze();
    const calls = mockMonth({ tick: async () => { throw new ApiError(500, "boom"); } });
    renderPage();
    const sheet = await open();
    await userEvent.click(await sheet.findByRole("button", { name: "Tuesday 13 October" }));
    await waitFor(() => expect(calls.filter((c) => c.startsWith("GET /api/habits/h1/days?"))).toHaveLength(2));
    expect(calls).toContain("DELETE /api/habits/h1/days/2026-10-13");
    expect(sheet.getByRole("button", { name: "Tuesday 13 October" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Skincare on 2026-10-13", hidden: true })).toHaveAttribute("aria-pressed", "true");
  });

  it("says a weekly habit's week, and its streaks in weeks", async () => {
    freeze();
    mockMonth({ habit: { per_week: 3, streak: 2 }, month: async () => ({ days: ["2026-10-13"], best: 4, per_week: 3 }) });
    renderPage();
    expect(await screen.findByText("1 of 3 this week")).toBeInTheDocument();
    expect(screen.getByText("2-week streak")).toBeInTheDocument();
    const sheet = await open();
    expect(await sheet.findByText("1 of 3 this week · 2-week streak · Best 4-week streak")).toBeInTheDocument();
  });

  // Counted in days before the edit: read as weeks it would be a streak nobody had.
  it("leaves out a best streak counted another way until the new one arrives", async () => {
    freeze();
    mockMonth({ habit: { per_week: 3, streak: 2 }, month: async () => ({ days: ["2026-10-13"], best: 30, per_week: null }) });
    renderPage();
    const sheet = await open();
    expect(await sheet.findByText("1 of 3 this week · 2-week streak")).toBeInTheDocument();
    expect(sheet.queryByText(/Best/)).toBeNull();
  });

  // Days are ticked in quick runs: the first one's refetch reads the server before the second has landed.
  it("keeps a second tick while the first one saves, and refetches after the last", async () => {
    freeze();
    const saved = new Set<string>();
    const land: (() => void)[] = [];
    let reads = 0;
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        return new Promise((resolve) => land.push(() => { saved.add(path.slice(-10)); resolve(undefined); })) as never;
      }
      if (path.startsWith("/api/habits/h1/days?")) {
        reads += 1;
        return { days: [...saved], best: 1, per_week: null } as never;
      }
      if (path.startsWith("/api/habits?")) return [habit({ recent: [...saved] })] as never;
      throw new Error(`unexpected ${path}`);
    });
    renderPage();
    const sheet = await open();
    const day = (name: string) => sheet.getByRole("button", { name });
    await userEvent.click(await sheet.findByRole("button", { name: "Monday 12 October" }));
    await userEvent.click(day("Tuesday 13 October"));
    await waitFor(() => expect(land).toHaveLength(2));
    await act(async () => {
      land[0]!();
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(day("Tuesday 13 October")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Skincare on 2026-10-13", hidden: true })).toHaveAttribute("aria-pressed", "true");
    expect(reads).toBe(1);
    land[1]!();
    await waitFor(() => expect(reads).toBe(2));
    expect(day("Monday 12 October")).toHaveAttribute("aria-pressed", "true");
    expect(day("Tuesday 13 October")).toHaveAttribute("aria-pressed", "true");
  });

  it("keeps a tick made while the month is being read again", async () => {
    freeze();
    const reads: ((m: HabitMonth) => void)[] = [];
    let ticks = 0;
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string, init?: RequestInit) => {
      // The first tick saves at once, and its refetch is what the second one meets.
      if (init?.method === "PUT") return (ticks++ ? new Promise(() => {}) : undefined) as never;
      if (path.startsWith("/api/habits/h1/days?")) return new Promise((resolve) => reads.push(resolve)) as never;
      if (path.startsWith("/api/habits?")) return [habit({})] as never;
      throw new Error(`unexpected ${path}`);
    });
    renderPage();
    const sheet = await open();
    await waitFor(() => expect(reads).toHaveLength(1));
    reads[0]!({ days: [], best: 0, per_week: null });
    await userEvent.click(await sheet.findByRole("button", { name: "Thursday 1 October" }));
    await waitFor(() => expect(reads).toHaveLength(2));
    await userEvent.click(sheet.getByRole("button", { name: "Friday 2 October" }));
    await act(async () => {
      reads[1]!({ days: ["2026-10-01"], best: 1, per_week: null });
      await new Promise((r) => setTimeout(r, 20));
    });
    for (const name of ["Thursday 1 October", "Friday 2 October"]) {
      expect(sheet.getByRole("button", { name })).toHaveAttribute("aria-pressed", "true");
    }
  });

  // On its side a phone is shorter than the month, and the arrows went off the top.
  it("scrolls inside the sheet when the screen is short", async () => {
    freeze();
    mockMonth();
    renderPage();
    const sheet = await open();
    const box = (await sheet.findByRole("group", { name: "October" })).closest(".overflow-y-auto");
    expect(box).toHaveClass("max-h-[70vh]");
    expect(box).toContainElement(sheet.getByRole("button", { name: "Previous month" }));
  });

  it("says so when the month can't load, with a retry", async () => {
    freeze();
    mockMonth({ month: async () => { throw new ApiError(500, "boom"); } });
    renderPage();
    const sheet = await open();
    expect(await sheet.findByText("Couldn't load this month.")).toHaveClass("text-negative");
    expect(sheet.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("says so offline with the month never opened, rather than loading for ever", async () => {
    freeze();
    mockMonth();
    renderPage();
    await screen.findByRole("button", { name: /Skincare$/ });
    onlineManager.setOnline(false);
    try {
      const sheet = await open();
      expect(await sheet.findByText("Couldn't load this month.")).toBeInTheDocument();
    } finally {
      onlineManager.setOnline(true);
    }
  });
});
