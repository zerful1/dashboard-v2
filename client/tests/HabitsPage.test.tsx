import { describe, it, expect, vi, afterEach, onTestFinished } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { onlineManager, QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { mondayOf, shiftISO, toLocalISO, type HabitMonth, type HabitSummary, type TimeOff } from "@dashboard/shared";
import { createQueryClient } from "../src/lib/queryClient";
import { HabitsPage } from "../src/features/habits/HabitsPage";
import { Announcer } from "../src/components/ui/Announcer";
import { spokenDate } from "../src/lib/dates";
import * as apiModule from "../src/lib/api";
import { ApiError } from "../src/lib/api";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }),
}));

const today = toLocalISO();
/** What a day's button on the road is called. */
const onDay = (date: string, name = "Skincare") => `${name}, ${spokenDate(date)}`;
const habit = (over: Partial<HabitSummary>): HabitSummary => ({
  id: "h1", user_id: "u1", name: "Skincare", emoji: "🫧", per_week: null, sort_order: 1, created_at: "", created: "", streak: 0, recent: [], ...over,
});

/** By method and path; every write answers at once. */
function mockApi(list: () => Promise<HabitSummary[]>, add?: () => Promise<unknown>, off: TimeOff[] = []) {
  const calls: { key: string; body?: unknown }[] = [];
  vi.spyOn(apiModule, "api").mockImplementation(async (path: string, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${path}`;
    calls.push({ key, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (key === "GET /api/time-off") return off as never;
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

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Presses `keys` in turn and gives the day the focus is on after each. */
const walk = async (...pressed: string[]) => {
  const seen: (string | null)[] = [];
  for (const key of pressed) {
    await userEvent.keyboard(`{${key}}`);
    seen.push(document.activeElement!.getAttribute("aria-label"));
  }
  return seen;
};

describe("HabitsPage by the keyboard", () => {
  // A month of days was 31 presses of Tab, for every habit, before anything under them.
  it("stops once at a habit's days, on today, and goes along them by the arrows", async () => {
    mockApi(async () => [habit({}), habit({ id: "h2", name: "Read", emoji: null })]);
    renderPage();
    const at = await screen.findByRole("button", { name: onDay(today) });
    act(() => at.focus());
    expect(await walk("ArrowRight", "ArrowLeft", "ArrowLeft", "Home", "ArrowLeft", "End")).toEqual(
      [0, -1, -2, -6, -6, 0].map((n) => onDay(shiftISO(today, n))),
    );
    await userEvent.keyboard("{ArrowLeft}");
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "Read" })).toHaveFocus();
    // Back where it was left.
    await userEvent.tab({ shift: true });
    expect(screen.getByRole("button", { name: onDay(shiftISO(today, -1)) })).toHaveFocus();
  });
});

describe("HabitsPage", () => {
  // A plain title, as on Weight and Insights.
  it("is headed Habits", async () => {
    mockApi(async () => [habit({})]);
    renderPage();
    expect(await screen.findByRole("heading", { level: 1, name: "Habits" })).toBeInTheDocument();
    expect(screen.queryByText("Daily habits")).toBeNull();
  });

  // The road is unbroken only between two days both done.
  it("joins neighbouring done days, and no others", async () => {
    mockApi(async () => [habit({ recent: [shiftISO(today, -3), shiftISO(today, -2), today] })]);
    renderPage();
    const day = (ago: number) => screen.getByRole("button", { name: onDay(shiftISO(today, -ago)) });
    await screen.findByRole("button", { name: onDay(today) });
    const joins = (ago: number) => [...day(ago).querySelectorAll("[data-road]")].map((s) => s.getAttribute("data-road"));
    expect(joins(3)).toEqual(["out"]);
    expect(joins(2)).toEqual(["in"]);
    expect(joins(1)).toEqual([]);
    expect(joins(0)).toEqual([]);
  });

  it("lists the habits as rows, while editing too", async () => {
    mockApi(async () => [habit({}), habit({ id: "h2", name: "Put on retainer", sort_order: 2 })]);
    renderPage();
    const rows = async () => within(await screen.findByRole("list", { name: "Your habits" })).getAllByRole("listitem");
    expect(await rows()).toHaveLength(2);
    await userEvent.click(screen.getByRole("button", { name: "Edit habits" }));
    expect(await rows()).toHaveLength(2);
    // Edit is gone and stood under the list, so the next Tab would have left the page.
    expect(screen.getByRole("heading", { name: "Edit habits" })).toHaveFocus();
  });

  // It went to the box round the list, where nothing shows it.
  it("gives the focus back to Edit after Done", async () => {
    mockApi(async () => [habit({})]);
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Edit habits" }));
    await userEvent.click(screen.getByRole("button", { name: /^Done/ }));
    expect(screen.getByRole("button", { name: "Edit habits" })).toHaveFocus();
  });

  // Edit is under the list and its boxes are at the top of it, which with a few habits was off a phone's screen.
  it("brings the start of the list into view when editing", async () => {
    const seen: [Element, unknown][] = [];
    Element.prototype.scrollIntoView = function (this: Element, how?: unknown) { seen.push([this, how]); };
    onTestFinished(() => void delete (Element.prototype as Partial<Element>).scrollIntoView);
    mockApi(async () => [habit({})]);
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Edit habits" }));
    expect(seen).toEqual([[screen.getByRole("heading", { name: "Edit habits" }), { block: "center" }]]);
  });

  it("toggles a day in the strip: PUT when it wasn't done, DELETE when it was", async () => {
    const yesterday = shiftISO(today, -1);
    const calls = mockApi(async () => [habit({ recent: [yesterday] })]);
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: onDay(today) }));
    await userEvent.click(screen.getByRole("button", { name: onDay(yesterday) }));
    await waitFor(() => expect(keys(calls)).toContain(`PUT /api/habits/h1/days/${today}`));
    expect(keys(calls)).toContain(`DELETE /api/habits/h1/days/${yesterday}`);
  });

  // Settings, built beside this page on a phone, shows the habit count.
  it("refreshes the stored-data figures after adding a habit", async () => {
    mockApi(async () => []);
    const qc = client();
    qc.setQueryData(["dataSummary", "u1"], {});
    render(<QueryClientProvider client={qc}><HabitsPage /></QueryClientProvider>);
    await userEvent.type(await screen.findByLabelText(/name/i), "Read");
    await userEvent.click(screen.getByRole("button", { name: /^Add/ }));
    await waitFor(() => expect(qc.getQueryState(["dataSummary", "u1"])?.isInvalidated).toBe(true));
  });

  // Insights' weekly review counts the same days.
  it("refreshes the weekly review after a tick", async () => {
    mockApi(async () => [habit({})]);
    const qc = client();
    qc.setQueryData(["insightsReview", "u1", "2026-09-21"], {});
    render(<QueryClientProvider client={qc}><HabitsPage /></QueryClientProvider>);
    await userEvent.click(await screen.findByRole("button", { name: onDay(today) }));
    await waitFor(() => expect(qc.getQueryState(["insightsReview", "u1", "2026-09-21"])?.isInvalidated).toBe(true));
  });

  it("offers a first habit when there are none, and sends the name trimmed", async () => {
    const calls = mockApi(async () => []);
    renderPage();
    expect(await screen.findByText("Your first habit")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit habits" })).toBeNull();
    await userEvent.type(screen.getByRole("textbox", { name: "Habit name" }), "  Read  ");
    // Pasted, not typed: typing can split an emoji into its surrogate halves.
    await userEvent.click(screen.getByRole("textbox", { name: "Emoji (optional)" }));
    await userEvent.paste("📖");
    await userEvent.click(screen.getByRole("button", { name: "Add habit" }));
    await waitFor(() => expect(calls.find((c) => c.key === "POST /api/habits")?.body).toEqual({ id: expect.any(String), name: "Read", emoji: "📖", per_week: null }));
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
    await waitFor(() => expect(calls.find((c) => c.key === "POST /api/habits")?.body).toEqual({ id: expect.any(String), name: "Run", emoji: null, per_week: 3 }));
  });

  it("changes how often in the edit row, and back to every day", async () => {
    const calls = mockApi(async () => [habit({ per_week: 2 })]);
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Edit habits" }));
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
    await userEvent.click(screen.getByRole("button", { name: "Edit habits" }));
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
    await userEvent.click(await screen.findByRole("button", { name: "Edit habits" }));
    await userEvent.click(screen.getByRole("button", { name: "Delete Skincare" }));
    expect(screen.getByText("Delete Skincare and its history?")).toBeInTheDocument();
    // Asking is not deleting, and the safe answer has the focus.
    expect(screen.getByRole("button", { name: "Keep" })).toHaveFocus();
    // The focus passes the question by, so both answers say it.
    for (const name of ["Keep", "Delete"]) expect(screen.getByRole("button", { name })).toHaveAccessibleDescription("Delete Skincare and its history?");
    await userEvent.click(screen.getByRole("button", { name: "Keep" }));
    expect(screen.queryByText("Delete Skincare and its history?")).toBeNull();
    expect(screen.getByRole("button", { name: "Delete Skincare" })).toHaveFocus();
    expect(keys(calls)).not.toContain("DELETE /api/habits/h1");
    await userEvent.click(screen.getByRole("button", { name: "Delete Skincare" }));
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(keys(calls)).toContain("DELETE /api/habits/h1"));
  });

  it("moves a habit and saves the whole order", async () => {
    const calls = mockApi(async () => [habit({}), habit({ id: "h2", name: "Put on retainer", sort_order: 2 })]);
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Edit habits" }));
    await userEvent.click(screen.getByRole("button", { name: "Move Put on retainer up" }));
    await waitFor(() =>
      expect(calls.find((c) => c.key === "POST /api/habits/reorder")?.body).toEqual({ ids: ["h2", "h1"] }),
    );
  });

  it("says where a moved habit went, and leaves the end's button to the keyboard, doing nothing", async () => {
    const calls = mockApi(async () => [habit({}), habit({ id: "h2", name: "Put on retainer", sort_order: 2 })]);
    render(<QueryClientProvider client={client()}><HabitsPage /><Announcer /></QueryClientProvider>);
    await userEvent.click(await screen.findByRole("button", { name: "Edit habits" }));
    const up = screen.getByRole("button", { name: "Move Skincare up" });
    expect(up).toHaveAttribute("aria-disabled", "true");
    expect(up).toBeEnabled();
    await userEvent.click(up);
    expect(keys(calls)).not.toContain("POST /api/habits/reorder");
    await userEvent.click(screen.getByRole("button", { name: "Move Skincare down" }));
    await waitFor(() => expect(document.querySelector("#announcer")).toHaveTextContent("Skincare moved below Put on retainer"));
  });

  // The second tap lands on the row that took the first one's place, and would move it back.
  it("moves a habit once for a double tap", async () => {
    let saved = [habit({}), habit({ id: "h2", name: "Put on retainer", sort_order: 2 })];
    const calls = mockApi(async () => saved);
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Edit habits" }));
    saved = [...saved].reverse();
    const clock = vi.spyOn(performance, "now").mockReturnValue(10_000);
    fireEvent.click(screen.getByRole("button", { name: "Move Skincare down" }));
    const risen = screen.getByRole("button", { name: "Move Put on retainer down" });
    await waitFor(() => expect(risen).toHaveAttribute("aria-disabled", "false"));
    const moves = () => calls.filter((c) => c.key === "POST /api/habits/reorder").map((c) => (c.body as { ids: string[] }).ids[0]);
    fireEvent.click(risen);
    clock.mockReturnValue(10_500);
    fireEvent.click(risen);
    await waitFor(() => expect(moves()).toEqual(["h2", "h1"]));
  });

  it("names each day by its habit and the date as it is said", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 25, 12));
    try {
      mockApi(async () => [habit({ name: "Read 20 pages" })]);
      renderPage();
      expect(await screen.findByRole("button", { name: "Read 20 pages, Saturday 19 December" })).toHaveAttribute("aria-pressed", "false");
    } finally {
      vi.useRealTimers();
    }
  });

  const nameBox = () => screen.getByRole("textbox", { name: "Habit name" });
  const addOne = async () => {
    await userEvent.type(await screen.findByRole("textbox", { name: "Habit name" }), "Read");
    await userEvent.click(screen.getByRole("textbox", { name: "Emoji (optional)" }));
    await userEvent.paste("📖");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "How often" }), "3 times a week");
    await userEvent.click(screen.getByRole("button", { name: "Add habit" }));
  };
  /** An add that waits for `fail`. */
  const slowAdd = () => {
    const held = { fail: () => {} };
    const add = () => new Promise((_, no) => { held.fail = () => no(new ApiError(500, "boom")); });
    return { held, add };
  };

  // The first habit's form goes as the row appears, so what was typed has to outlive it.
  it("brings back what was typed when adding the first habit fails", async () => {
    const { held, add } = slowAdd();
    mockApi(async () => [], add);
    renderPage();
    await addOne();
    expect(await screen.findByRole("button", { name: "📖 Read" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Habit name" })).toBeNull();
    await act(async () => held.fail());
    await waitFor(() => expect(nameBox()).toHaveValue("Read"));
    expect(screen.getByRole("textbox", { name: "Emoji (optional)" })).toHaveValue("📖");
    expect(screen.getByRole("combobox", { name: "How often" })).toHaveDisplayValue("3 times a week");
  });

  // Its answer can be lost on the way back, and a habit added again would then be there twice.
  it("sends a habit that failed again under the id it had", async () => {
    let tries = 0;
    const calls = mockApi(async () => [], async () => {
      if (!tries++) throw new ApiError(0, "Timed out", "timeout");
      return habit({ id: "new" });
    });
    renderPage();
    await addOne();
    await waitFor(() => expect(nameBox()).toHaveValue("Read"));
    await userEvent.click(screen.getByRole("button", { name: "Add habit" }));
    const sent = () => calls.filter((c) => c.key === "POST /api/habits").map((c) => (c.body as { id: string }).id);
    await waitFor(() => expect(sent()).toHaveLength(2));
    expect(new Set(sent()).size).toBe(1);
  });

  it("empties the form as it sends it, and leaves it empty once saved", async () => {
    const calls = mockApi(async () => [habit({})]);
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Edit habits" }));
    await addOne();
    await waitFor(() => expect(keys(calls)).toContain("POST /api/habits"));
    expect(nameBox()).toHaveValue("");
    expect(screen.getByRole("combobox", { name: "How often" })).toHaveDisplayValue("Every day");
  });

  it("keeps what has been typed since, when adding fails", async () => {
    const { held, add } = slowAdd();
    mockApi(async () => [habit({})], add);
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Edit habits" }));
    await addOne();
    await userEvent.type(nameBox(), "Walk");
    await act(async () => held.fail());
    await waitFor(() => expect(screen.queryByRole("button", { name: "Delete Read" })).toBeNull());
    expect(nameBox()).toHaveValue("Walk");
    expect(screen.getByRole("textbox", { name: "Emoji (optional)" })).toHaveValue("");
  });

  /** The edit list, with each rename held until answered. Only the first list answers, so the page's own writes decide what shows. */
  async function editing() {
    const held = { ok: () => {}, fail: () => {} };
    let lists = 0;
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string, init?: RequestInit) => {
      if (init?.method === "PATCH") {
        return new Promise((ok, no) => Object.assign(held, { ok: () => ok(undefined), fail: () => no(new ApiError(500, "boom")) })) as never;
      }
      if (path.startsWith("/api/habits?")) return (lists++ ? new Promise(() => {}) : [habit({})]) as never;
      if (path === "/api/time-off") return [] as never;
      throw new Error(`unexpected ${path}`);
    });
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Edit habits" }));
    return held;
  }
  const retype = async (label: string, value: string) => {
    const box = screen.getByRole("textbox", { name: label });
    await userEvent.clear(box);
    await userEvent.type(box, `${value}{Enter}`);
  };

  it("puts the habit's name and emoji back in their boxes when saving them fails", async () => {
    const held = await editing();
    await retype("Name for Skincare", "Skin care");
    expect(await screen.findByRole("textbox", { name: "Name for Skin care" })).toHaveValue("Skin care");
    await act(async () => held.fail());
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Name for Skincare" })).toHaveValue("Skincare"));
    await retype("Emoji for Skincare", "x");
    expect(screen.getByRole("textbox", { name: "Emoji for Skincare" })).toHaveValue("x");
    await act(async () => held.fail());
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Emoji for Skincare" })).toHaveValue("🫧"));
  });

  it("keeps the new name in the box once a rename has saved", async () => {
    const held = await editing();
    await retype("Name for Skincare", "Skin care");
    const box = await screen.findByRole("textbox", { name: "Name for Skin care" });
    await act(async () => held.ok());
    expect(box).toHaveValue("Skin care");
  });

  it("keeps what has been typed since, when saving a name fails", async () => {
    const held = await editing();
    await retype("Name for Skincare", "Skin care");
    const box = await screen.findByRole("textbox", { name: "Name for Skin care" });
    await userEvent.type(box, " daily");
    await act(async () => held.fail());
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Name for Skincare" })).toHaveValue("Skin care daily"));
  });

  // Done once unmounted the rows and dropped an unsaved rename.
  it("keeps a rename when Done is tapped", async () => {
    const calls = mockApi(async () => [habit({})]);
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Edit habits" }));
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
    await userEvent.click(await screen.findByRole("button", { name: "Edit habits" }));
    const field = screen.getByRole("textbox", { name: "Name for Skincare" });
    await userEvent.clear(field);
    await userEvent.type(field, "Skin care{Enter}");
    await waitFor(() =>
      expect(calls.find((c) => c.key === "PATCH /api/habits/h1")?.body).toEqual({ name: "Skin care", emoji: "🫧" }),
    );
  });

  // There is no keyboard to put away on a desktop, and leaving the box lost the place in the list.
  it.each([
    ["stays in the box on a desktop", true],
    ["leaves it on a phone, which puts the keyboard away", false],
  ])("Enter %s", async (_does, wide) => {
    if (wide) vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    const calls = mockApi(async () => [habit({})]);
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Edit habits" }));
    const field = screen.getByRole("textbox", { name: "Name for Skincare" });
    await userEvent.type(field, "!{Enter}");
    await waitFor(() => expect(keys(calls)).toContain("PATCH /api/habits/h1"));
    expect(document.activeElement === field).toBe(wide);
  });

  // A just-added habit has no server id yet, and any action on it failed with 'Validation failed'.
  it("holds a just-added habit's controls until the server has saved it", async () => {
    mockApi(async () => [], () => new Promise(() => {}));
    renderPage();
    await userEvent.type(await screen.findByRole("textbox", { name: "Habit name" }), "Read");
    await userEvent.click(screen.getByRole("button", { name: "Add habit" }));
    expect(await screen.findByRole("button", { name: onDay(today, "Read") })).toBeDisabled();
  });

  // Two quick moves could land the other way round and leave the server on the older order.
  it("sends one move at a time, in order", async () => {
    const calls = mockApi(async () => [habit({}), habit({ id: "h2", name: "Put on retainer", sort_order: 2 })]);
    const answers = vi.mocked(apiModule.api).getMockImplementation()!;
    const land: (() => void)[] = [];
    vi.mocked(apiModule.api).mockImplementation(async (path: string, init?: RequestInit) => {
      const answer = await answers(path, init);
      if (path === "/api/habits/reorder") await new Promise<void>((yes) => land.push(yes));
      return answer as never;
    });
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Edit habits" }));
    const sent = () => calls.filter((c) => c.key === "POST /api/habits/reorder").length;
    vi.spyOn(performance, "now").mockReturnValue(1000);
    fireEvent.click(screen.getByRole("button", { name: "Move Skincare down" }));
    vi.mocked(performance.now).mockReturnValue(2000);
    await waitFor(() => expect(screen.getByRole("button", { name: "Move Skincare up" })).toHaveAttribute("aria-disabled", "false"));
    fireEvent.click(screen.getByRole("button", { name: "Move Skincare up" }));
    await waitFor(() => expect(land).toHaveLength(1));
    await new Promise((done) => setTimeout(done, 60));
    expect(sent()).toBe(1);
    const reads = () => calls.filter((c) => c.key.startsWith("GET /api/habits")).length;
    const before = reads();
    land[0]!();
    await waitFor(() => expect(sent()).toBe(2));
    // Read again now, the list would show the first move only.
    expect(reads()).toBe(before);
    land[1]!();
    await waitFor(() => expect(reads()).toBe(before + 1));
  });

  it("doesn't reorder while a new habit is still saving", async () => {
    mockApi(async () => [habit({})], () => new Promise(() => {}));
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Edit habits" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Habit name" }), "Read");
    await userEvent.click(screen.getByRole("button", { name: "Add habit" }));
    expect(await screen.findByRole("button", { name: "Delete Read" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Move Skincare down" })).toBeDisabled();
  });

  it("stops offering the add form at 12", async () => {
    mockApi(async () => Array.from({ length: 12 }, (_, i) => habit({ id: `h${i}`, name: `Habit ${i}`, sort_order: i + 1 })));
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Edit habits" }));
    expect(screen.getByText("You can have up to 12 habits.")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Habit name" })).toBeNull();
  });

  it("says so when habits can't load, with a retry", async () => {
    mockApi(async () => {
      throw new ApiError(500, "boom");
    });
    renderPage();
    const said = await screen.findByText("Couldn't load your habits");
    // Problem marks a failure with its red cross.
    expect(said.parentElement!.querySelector('[data-node="problem"]')).toHaveClass("text-negative");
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
  /** The open month's big numbers with their words. */
  const streaks = () =>
    within(screen.getByRole("dialog")).queryAllByText(/ streak$/).map((words) => words.parentElement!.textContent);
  async function open() {
    await userEvent.click(await screen.findByRole("button", { name: /Skincare$/ }));
    return within(await screen.findByRole("dialog", { name: "🫧 Skincare" }));
  }

  it("opens from the habit's name on this month, Monday first, with both streaks", async () => {
    freeze();
    const calls = mockMonth();
    renderPage();
    const sheet = await open();
    const grid = within(await sheet.findByRole("toolbar", { name: "October" }));
    expect(calls).toContain("GET /api/habits/h1/days?month=2026-10&today=2026-10-14");
    expect(grid.getAllByRole("button")).toHaveLength(31);
    // 1 October 2026 is a Thursday: the fourth column.
    expect(grid.getByRole("button", { name: "Thursday 1 October" })).toHaveStyle({ gridColumnStart: "4" });
    expect(grid.getByRole("button", { name: "Tuesday 13 October" })).toHaveAttribute("aria-pressed", "true");
    expect(grid.getByRole("button", { name: "Wednesday 14 October" })).toBeEnabled();
    expect(grid.getByRole("button", { name: "Thursday 15 October" })).toBeDisabled();
    expect(streaks()).toEqual(["1 day streak", "9 best streak"]);
  });

  // It was 31 presses of Tab to get past it.
  it("is one stop for Tab, with the arrows between its days and weeks", async () => {
    freeze();
    mockMonth();
    renderPage();
    const sheet = await open();
    const grid = within(await sheet.findByRole("toolbar", { name: "October" }));
    const today = grid.getByRole("button", { name: "Wednesday 14 October" });
    expect(grid.getAllByRole("button").filter((b) => b.tabIndex === 0)).toEqual([today]);
    act(() => today.focus());
    await userEvent.keyboard("{ArrowUp}{ArrowLeft}");
    const at = grid.getByRole("button", { name: "Tuesday 6 October" });
    expect(at).toHaveFocus();
    expect(grid.getAllByRole("button").filter((b) => b.tabIndex === 0)).toEqual([at]);
    // Days still to come can't be ticked, so it stops at today.
    await userEvent.keyboard("{ArrowDown}{ArrowDown}{End}");
    expect(today).toHaveFocus();
  });

  it("says there is no streak now, or none yet if there never was one", async () => {
    freeze();
    let answer!: () => void;
    const asked = new Promise<void>((yes) => (answer = yes));
    mockMonth({ habit: { streak: 0, recent: [] }, month: () => asked.then(() => ({ days: ["2026-10-02"], best: 9, per_week: null })) });
    renderPage();
    const sheet = await open();
    expect(sheet.getByText("No streak yet")).toBeInTheDocument();
    answer();
    expect(await sheet.findByText("No streak now")).toBeInTheDocument();
    expect(streaks()).toEqual(["9 best streak"]);
  });

  it("steps back through the months, and never past this one", async () => {
    freeze();
    const calls = mockMonth({ month: async (m) => ({ days: m === "2026-09" ? ["2026-09-30"] : [], best: 1, per_week: null }) });
    renderPage();
    const sheet = await open();
    expect(sheet.getByRole("button", { name: "Next month" })).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(sheet.getByRole("button", { name: "Previous month" }));
    const grid = within(await sheet.findByRole("toolbar", { name: "September" }));
    expect(grid.getByRole("button", { name: "Wednesday 30 September" })).toHaveAttribute("aria-pressed", "true");
    expect(calls).toContain("GET /api/habits/h1/days?month=2026-09&today=2026-10-14");
    await userEvent.click(sheet.getByRole("button", { name: "Next month" }));
    expect(await sheet.findByRole("toolbar", { name: "October" })).toBeInTheDocument();
    expect(sheet.getByRole("button", { name: "Next month" })).toHaveAttribute("aria-disabled", "true");
  });

  it("goes from the month to editing", async () => {
    freeze();
    mockMonth();
    renderPage();
    const sheet = await open();
    await userEvent.click(sheet.getByRole("button", { name: "Edit habits" }));
    expect(await screen.findByRole("textbox", { name: "Name for Skincare" })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("ticks a day in the month and the list behind it at once", async () => {
    freeze();
    const calls = mockMonth({ tick: () => new Promise(() => {}) });
    renderPage();
    const sheet = await open();
    await userEvent.click(await sheet.findByRole("button", { name: "Wednesday 14 October" }));
    await waitFor(() => expect(sheet.getByRole("button", { name: "Wednesday 14 October" })).toHaveAttribute("aria-pressed", "true"));
    expect(streaks()).toEqual(["2 day streak", "9 best streak"]);
    expect(screen.getByRole("button", { name: "Skincare, Wednesday 14 October", hidden: true })).toHaveAttribute("aria-pressed", "true");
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
    expect(screen.getByRole("button", { name: "Skincare, Tuesday 13 October", hidden: true })).toHaveAttribute("aria-pressed", "true");
  });

  it("says a weekly habit's week, and its streaks in weeks", async () => {
    freeze();
    mockMonth({ habit: { per_week: 3, streak: 2 }, month: async () => ({ days: ["2026-10-13"], best: 4, per_week: 3 }) });
    renderPage();
    expect(await screen.findByText("1 of 3 this week")).toBeInTheDocument();
    expect(screen.getByText("2-week streak")).toBeInTheDocument();
    const sheet = await open();
    await waitFor(() => expect(streaks()).toEqual(["2 week streak", "4 best streak"]));
    expect(sheet.getByText("1 of 3 this week")).toBeInTheDocument();
  });

  // Counted in days before the edit: read as weeks it would be a streak nobody had.
  it("leaves out a best streak counted another way until the new one arrives", async () => {
    freeze();
    mockMonth({ habit: { per_week: 3, streak: 2 }, month: async () => ({ days: ["2026-10-13"], best: 30, per_week: null }) });
    renderPage();
    const sheet = await open();
    await sheet.findByRole("toolbar", { name: "October" });
    expect(streaks()).toEqual(["2 week streak"]);
    expect(sheet.getByText("1 of 3 this week")).toBeInTheDocument();
    expect(sheet.queryByText(/best/i)).toBeNull();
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
    expect(screen.getByRole("button", { name: "Skincare, Tuesday 13 October", hidden: true })).toHaveAttribute("aria-pressed", "true");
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

  // On its side a phone is shorter than the month: the sheet's own body scrolls, arrows and all.
  it("scrolls inside the sheet when the screen is short", async () => {
    freeze();
    mockMonth();
    renderPage();
    const sheet = await open();
    const box = (await sheet.findByRole("toolbar", { name: "October" })).closest(".overflow-y-auto");
    expect(screen.getByRole("dialog")).toContainElement(box as HTMLElement);
    expect(box).toContainElement(sheet.getByRole("button", { name: "Previous month" }));
  });

  it("says so when the month can't load, with a retry", async () => {
    freeze();
    mockMonth({ month: async () => { throw new ApiError(500, "boom"); } });
    renderPage();
    const sheet = await open();
    const said = await sheet.findByText("Couldn't load this month");
    expect(said.parentElement!.querySelector('[data-node="problem"]')).toHaveClass("text-negative");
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
      expect(await sheet.findByText("Couldn't load this month")).toBeInTheDocument();
    } finally {
      onlineManager.setOnline(true);
    }
  });
});

describe("HabitsPage on a wide desktop", () => {
  const wide = (iso: string) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${iso}T12:00:00`));
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    vi.stubGlobal("innerWidth", 1440);
  };
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  /** The list, and one habit's month. */
  function mockMonth(list: HabitSummary[], month: () => Promise<HabitMonth>) {
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
      if (path.startsWith("/api/habits/h1/days?")) return (await month()) as never;
      if (path.startsWith("/api/habits?")) return list as never;
      throw new Error(`unexpected ${path}`);
    });
  }
  const day = (d: string) => screen.queryByRole("button", { name: onDay(d) });

  it("runs the road down the whole month, with the best streak beside it", async () => {
    wide("2026-09-23");
    mockMonth([habit({ streak: 2, recent: ["2026-09-22", "2026-09-23"] })], async () => ({ days: ["2026-09-02", "2026-09-22", "2026-09-23"], best: 9, per_week: null }));
    renderPage();
    await screen.findByText("best 9");
    expect(day("2026-09-02")).toHaveAttribute("aria-pressed", "true");
    expect(day("2026-09-03")).toHaveAttribute("aria-pressed", "false");
    expect(day("2026-09-23")).toHaveAttribute("aria-pressed", "true");
    // Days to come are drawn, not offered.
    expect(day("2026-09-24")).toBeNull();
  });

  // An empty ring would read as a day missed.
  it("claims nothing about older days until the month is in", async () => {
    wide("2026-09-23");
    mockMonth([habit({ recent: ["2026-09-23"] })], () => new Promise(() => {}));
    renderPage();
    await waitFor(() => expect(day("2026-09-23")).toHaveAttribute("aria-pressed", "true"));
    expect(day("2026-09-17")).toHaveAttribute("aria-pressed", "false");
    expect(day("2026-09-16")).toBeNull();
    expect(screen.queryByText(/^best/)).toBeNull();
  });

  it("keeps the last seven days at the start of a month", async () => {
    wide("2026-10-01");
    mockMonth([habit({ recent: ["2026-09-30"] })], async () => ({ days: [], best: 1, per_week: null }));
    renderPage();
    await waitFor(() => expect(day("2026-09-30")).toHaveAttribute("aria-pressed", "true"));
    expect(day("2026-09-25")).toBeInTheDocument();
    expect(day("2026-09-24")).toBeNull();
  });
});

describe("HabitsPage, a weekly habit and time off", () => {
  const monday = mondayOf(today);
  const spell = (start_date: string): TimeOff => ({ id: "off1", user_id: "u1", start_date, end_date: shiftISO(monday, 6), reason: null, created_at: "" });

  it("counts and draws the week's lowered target, on the row and in the month", async () => {
    mockApi(async () => [habit({ per_week: 3 })], undefined, [spell(shiftISO(monday, 1))]);
    const list = vi.mocked(apiModule.api).getMockImplementation()!;
    vi.mocked(apiModule.api).mockImplementation(async (path: string, init?: RequestInit) =>
      path.startsWith("/api/habits/h1/days?") ? ({ days: [], best: 0, per_week: 3 } as never) : list(path, init));
    renderPage();
    expect(await screen.findByRole("img", { name: "0 of 1 this week" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "\ud83e\udee7 Skincare" }));
    expect(within(await screen.findByRole("dialog")).getByRole("img", { name: "0 of 1 this week" })).toBeInTheDocument();
  });

  it("draws no bar for a week wholly off", async () => {
    mockApi(async () => [habit({ per_week: 3 })], undefined, [spell(monday)]);
    renderPage();
    expect(await screen.findByText("Off this week")).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /this week/ })).toBeNull();
  });
});
