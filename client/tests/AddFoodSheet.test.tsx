import { describe, it, expect, vi, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Announcer } from "../src/components/ui/Announcer";
import { AddFood } from "../src/features/nutrition/AddFood";
import { AddFoodSheet } from "../src/features/nutrition/AddFoodSheet";
import * as apiModule from "../src/lib/api";
import { ApiError } from "../src/lib/api";
import { pressEnter } from "./pressEnter";
import { FOOD_SEARCH_MAX, type FoodSearchResult, type RecentFood } from "@dashboard/shared";

vi.mock("@/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }),
}));

const per100g = { kcal: 380, p: 13, f: 7, c: 65, fibre: 9 };
const SEARCH: FoodSearchResult = {
  hits: [
    { source: "off", externalId: "5000", name: "Oat bar", brand: "Brand", servings: [{ label: "100 g", grams: 100, ...per100g }], per100g },
    { source: "cofid", externalId: "11-800", name: "Oats, rolled", servings: [{ label: "100 g", grams: 100, ...per100g }], per100g },
  ],
  warnings: ["Branded foods are unavailable right now"],
};
const RECENT: RecentFood[] = [
  {
    entry: {
      id: "e1", user_id: "u1", date: "2026-09-22", logged_at: "", food_item_id: "i1", name: "Oats, rolled",
      quantity: 50, unit: "g", calories: 190, protein_g: 6.5, fat_g: 3.5, carbs_g: 32.5,
      fibre_g: 4.5, sugar_g: null, sat_fat_g: null, salt_g: null,
    },
    item: null,
  },
];

/** `logged`: the foods eaten before that a search finds. */
function mockApi(recent: () => Promise<RecentFood[]> = async () => RECENT, logged: () => Promise<RecentFood[]> = async () => []) {
  const calls: string[] = [];
  vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
    calls.push(path);
    if (path.startsWith("/api/food/search")) return SEARCH as never;
    if (path.startsWith("/api/nutrition/recents?q=")) return (await logged()) as never;
    if (path.startsWith("/api/nutrition/recents")) return (await recent()) as never;
    throw new Error(`unexpected ${path}`);
  });
  return calls;
}

let lastClient: QueryClient;
function renderSheet(addEntry = { mutate: vi.fn(), isPending: false }, past = false) {
  lastClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={lastClient}>
      <AddFoodSheet open onClose={() => {}} date="2026-09-23" today={past ? "2026-09-24" : undefined} addEntry={addEntry as never} />
    </QueryClientProvider>,
  );
  return addEntry;
}

afterEach(() => {
  vi.restoreAllMocks();
  Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
});

describe("AddFoodSheet", () => {
  // Browsing an old day, it was the only word of where the food would go.
  it.each([
    [false, "Add food"],
    [true, "Add food to Wed 23 Sep"],
  ])("names the day when it is a past one (%s)", (past, name) => {
    mockApi();
    renderSheet(undefined, past);
    expect(screen.getByRole("dialog", { name })).toBeInTheDocument();
  });

  it.each([
    ["how many it found", SEARCH, "2 foods found"],
    ["that nothing matches", { hits: [] }, "No matches"],
    ["that it failed", null, "Search failed"],
  ])("says aloud %s, as the list fills in without a word", async (_what, answer, words) => {
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
      if (!path.startsWith("/api/food/search")) return [] as never;
      if (!answer) throw new ApiError(500, "boom");
      return answer as never;
    });
    renderSheet();
    render(<Announcer />);
    await userEvent.type(await screen.findByLabelText("Search foods"), "oats");
    await waitFor(() => expect(document.getElementById("announcer")).toHaveTextContent(words));
  });

  // "Try again" is the wrong advice to someone searching too fast.
  it.each([
    [new ApiError(429, "Too many searches. Try again in a few minutes."), "Too many searches. Try again in a few minutes."],
    [new ApiError(500, "Something went wrong"), "Search failed"],
  ])("says why a search failed (%#)", async (err, says) => {
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
      if (path.startsWith("/api/food/search")) throw err;
      return [] as never;
    });
    renderSheet();
    await userEvent.type(await screen.findByLabelText("Search foods"), "oats");
    expect(await screen.findByText(says)).toBeInTheDocument();
  });

  // "Try again" had nothing to try with: only another word searched again.
  it.each([
    ["a search", "Search failed", "/api/food/search", "Oat bar"],
    ["the recent foods", "Couldn't load your recent foods", "/api/nutrition/recents", "Oats, rolled"],
  ])("tries %s again on Retry", async (what, says, fails, found) => {
    mockApi();
    const answers = vi.mocked(apiModule.api).getMockImplementation()!;
    let down = true;
    vi.mocked(apiModule.api).mockImplementation(async (path: string, init?: RequestInit) => {
      if (down && path.startsWith(fails)) throw new ApiError(500, "boom");
      return answers(path, init) as never;
    });
    renderSheet();
    await userEvent.click(await screen.findByRole("tab", { name: what === "a search" ? "Search" : "Recent" }));
    if (what === "a search") await userEvent.type(screen.getByLabelText("Search foods"), "oats");
    expect(await screen.findByText(says)).toBeInTheDocument();
    down = false;
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText(found)).toBeInTheDocument();
  });

  it("takes a search no longer than the server will look for", async () => {
    mockApi();
    renderSheet();
    await userEvent.click(await screen.findByRole("tab", { name: "Search" }));
    expect(screen.getByLabelText("Search foods")).toHaveAttribute("maxlength", String(FOOD_SEARCH_MAX));
  });

  it("searches, shows branded then generic hits with any warning, and logs the pick", async () => {
    mockApi();
    const addEntry = renderSheet();
    await userEvent.click(await screen.findByRole("tab", { name: "Search" }));
    await userEvent.type(screen.getByLabelText("Search foods"), "oats");
    await waitFor(() => expect(screen.getByText("Oats, rolled")).toBeInTheDocument());
    expect(screen.getByText("Branded foods are unavailable right now")).toBeInTheDocument();

    await userEvent.click(screen.getByText("Oats, rolled"));
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(addEntry.mutate).toHaveBeenCalledWith(
      expect.objectContaining({ date: "2026-09-23", calories: 380, food: expect.objectContaining({ source: "cofid", external_id: "11-800" }) }),
    );
  });

  // Search-a-licious 2.0 lists most branded products without nutrients; a pick reads them by barcode, as a scan does.
  it("reads a hit listed without nutrients by its barcode when picked", async () => {
    const bare = { source: "off" as const, externalId: "5000157145529", name: "Heinz Beans", brand: "Heinz", barcode: "5000157145529", servings: [], per100g: null };
    const full = { ...bare, servings: [{ label: "100 g", grams: 100, ...per100g }], per100g };
    const calls: string[] = [];
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
      calls.push(path);
      if (path.startsWith("/api/food/search")) return { hits: [bare] } as never;
      if (path.startsWith("/api/food/barcode/")) return { source: "off", hit: full } as never;
      if (path.startsWith("/api/nutrition/recents")) return [] as never;
      throw new Error(`unexpected ${path}`);
    });
    const addEntry = renderSheet();
    await userEvent.type(await screen.findByLabelText("Search foods"), "beans");
    await userEvent.click(await screen.findByText("Heinz Beans"));
    await userEvent.click(await screen.findByRole("button", { name: "Add" }));
    expect(calls).toContain("/api/food/barcode/5000157145529");
    expect(calls.find((p) => p.startsWith("/api/food/search"))).toContain("&bare=1");
    expect(addEntry.mutate).toHaveBeenCalledWith(expect.objectContaining({ calories: 380, food: expect.objectContaining({ external_id: "5000157145529" }) }));
  });

  it("says so when a picked product has no nutrition after all", async () => {
    const bare = { source: "off" as const, externalId: "5000157145529", name: "Heinz Beans", barcode: "5000157145529", servings: [], per100g: null };
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
      if (path.startsWith("/api/food/search?q=beans")) return { hits: [bare] } as never;
      if (path.startsWith("/api/food/search")) return SEARCH as never;
      if (path.startsWith("/api/food/barcode/")) throw new apiModule.ApiError(404, "That barcode isn't in Open Food Facts");
      if (path.startsWith("/api/nutrition/recents")) return [] as never;
      throw new Error(`unexpected ${path}`);
    });
    renderSheet();
    await userEvent.type(await screen.findByLabelText("Search foods"), "beans");
    render(<Announcer />);
    await userEvent.click(await screen.findByText("Heinz Beans"));
    // Under the food that was pressed: over the results it could be off the screen, or beside another food.
    const said = await screen.findByText("Open Food Facts has no nutrition for that product", { ignore: "#announcer" });
    expect(said.closest("button")).toHaveTextContent("Heinz Beans");
    await waitFor(() => expect(document.getElementById("announcer")).toHaveTextContent("Open Food Facts has no nutrition for that product"));
    // A new search's results don't carry the old failure.
    await userEvent.clear(screen.getByLabelText("Search foods"));
    await userEvent.type(screen.getByLabelText("Search foods"), "oats");
    await screen.findByText("Oat bar");
    expect(screen.queryByText("Open Food Facts has no nutrition for that product", { ignore: "#announcer" })).toBeNull();
  });

  it("does not search offline, and says why", async () => {
    Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
    const calls = mockApi();
    renderSheet();
    await userEvent.click(await screen.findByRole("tab", { name: "Search" }));
    await userEvent.type(screen.getByLabelText("Search foods"), "oats");
    expect(screen.getByText("Search needs a connection.")).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 400));
    expect(calls.some((p) => p.startsWith("/api/food/search"))).toBe(false);
  });

  it("re-logs a recent food at the amount last used", async () => {
    mockApi();
    renderSheet();
    await userEvent.click(screen.getByRole("tab", { name: "Recent" }));
    await userEvent.click(await screen.findByText("Oats, rolled"));
    expect(screen.getByLabelText("Amount (g)")).toHaveValue("50");
  });

  it("logs a typed-in food by the serving", async () => {
    mockApi();
    const addEntry = renderSheet();
    await userEvent.click(screen.getByRole("tab", { name: "Custom" }));
    await userEvent.type(screen.getByLabelText("Name"), "Chicken wrap");
    await userEvent.click(screen.getByRole("button", { name: "Per serving" }));
    await userEvent.type(screen.getByLabelText("Calories (kcal)"), "610");
    await userEvent.type(screen.getByLabelText("Protein (g)"), "38");
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(addEntry.mutate).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Chicken wrap", unit: "serving", quantity: 1, calories: 610, protein_g: 38,
        food: expect.objectContaining({ source: "manual", external_id: null, kcal_per_serving: 610, kcal_per_100g: null }),
      }),
      // What to do if the save fails.
      { onError: expect.any(Function) },
    );
  });

  it("goes on to the amount on Enter, once the food is filled in", async () => {
    mockApi();
    renderSheet();
    await userEvent.click(screen.getByRole("tab", { name: "Custom" }));
    await userEvent.type(screen.getByLabelText("Name"), "Chicken wrap");
    pressEnter();
    expect(screen.getByLabelText("Name")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Calories (kcal)"), "610");
    pressEnter();
    expect(await screen.findByLabelText("Amount (g)")).toBeInTheDocument();
  });

  it("credits the food data", () => {
    mockApi();
    renderSheet();
    expect(screen.getByRole("link", { name: "Open Food Facts" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Government Licence v3.0" })).toBeInTheDocument();
  });

  // Most adds are a repeat, but the sheet always opened on Search.
  it("opens on Recent when there is something to re-log", async () => {
    mockApi();
    renderSheet();
    await waitFor(() => expect(screen.getByRole("tab", { name: "Recent" })).toHaveAttribute("aria-selected", "true"));
    expect(screen.getByText("Oats, rolled")).toBeInTheDocument();
  });

  it("opens on Search when nothing has been logged yet", async () => {
    mockApi(async () => []);
    renderSheet();
    await waitFor(() => expect(screen.getByRole("tab", { name: "Search" })).toHaveAttribute("aria-selected", "true"));
    expect(screen.getByLabelText("Search foods")).toBeInTheDocument();
  });

  // The opening tab is decided once; a tab the user picks wins.
  it("keeps a tab picked before the recent foods arrive", async () => {
    let arrive!: () => void;
    mockApi(() => new Promise((resolve) => (arrive = () => resolve(RECENT))));
    renderSheet();
    await userEvent.click(screen.getByRole("tab", { name: "Search" }));
    await userEvent.type(screen.getByLabelText("Search foods"), "oa");
    arrive();
    // Judge only once the list has landed and React has rendered it.
    await waitFor(() => expect(lastClient.getQueryState(["recents", "u1"])?.status).toBe("success"));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(screen.getByRole("tab", { name: "Search" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByLabelText("Search foods")).toHaveValue("oa");
  });

  it("tidies a brand slug for display, and stores the brand as it came", async () => {
    const hit = { ...SEARCH.hits[0]!, brand: "aldi, ashfield-farm" };
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
      if (path.startsWith("/api/food/search")) return { hits: [hit] } as never;
      if (path.startsWith("/api/nutrition/recents")) return [] as never;
      throw new Error(`unexpected ${path}`);
    });
    const addEntry = renderSheet();
    await userEvent.type(await screen.findByLabelText("Search foods"), "oats");
    await userEvent.click(await screen.findByText("Oat bar"));
    expect(screen.getByText("Aldi")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(addEntry.mutate).toHaveBeenCalledWith(
      expect.objectContaining({ food: expect.objectContaining({ brand: "aldi, ashfield-farm" }) }),
    );
  });

  // The search text was lost on Back from the amount step.
  it("keeps the search text when stepping back from the amount step", async () => {
    mockApi();
    renderSheet();
    await userEvent.click(await screen.findByRole("tab", { name: "Search" }));
    await userEvent.type(screen.getByLabelText("Search foods"), "oats");
    await userEvent.click(await screen.findByText("Oat bar"));
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByLabelText("Search foods")).toHaveValue("oats");
    // Not focused: the keyboard would cover the results being gone back to.
    expect(screen.getByLabelText("Search foods")).not.toHaveFocus();
  });
});

/** Moves the double-tap clock on without waiting for it. */
function clock() {
  const real = performance.now.bind(performance);
  let ahead = 0;
  vi.spyOn(performance, "now").mockImplementation(() => real() + ahead);
  return { pass: (ms: number) => (ahead += ms) };
}
const status = () => screen.getByText((_t, el) => el?.getAttribute("role") === "status" && el.tagName === "P");

function renderClosable(addEntry: { mutate: ReturnType<typeof vi.fn>; isError?: boolean } = { mutate: vi.fn() }) {
  const onClose = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const ui = (entry: typeof addEntry) => (
    <QueryClientProvider client={client}>
      <AddFoodSheet open onClose={onClose} date="2026-09-23" addEntry={entry as never} />
    </QueryClientProvider>
  );
  const { rerender } = render(ui(addEntry));
  return { addEntry, onClose, fail: () => rerender(ui({ ...addEntry, isError: true })) };
}

describe("AddFoodSheet, after an add", () => {
  const addOats = async () => {
    await userEvent.click(await screen.findByText("Oats, rolled"));
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
  };

  it("stays open on the tab it came from, says what was added, and closes with Done", async () => {
    const time = clock();
    mockApi();
    const { onClose } = renderClosable();
    expect(status()).toHaveTextContent("");
    expect(screen.queryByRole("button", { name: "Done" })).not.toBeInTheDocument();
    await addOats();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("tab", { name: "Recent" })).toHaveAttribute("aria-selected", "true");
    expect(status()).toHaveTextContent("Added Oats, rolled");
    expect(screen.getByRole("button", { name: "Done" })).toHaveFocus();
    time.pass(400);
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // The Add button gives way to the list, so a double tap's second half would land on a food or on Done.
  it("ignores taps for a moment after an add, then takes them", async () => {
    const time = clock();
    mockApi();
    const { addEntry, onClose } = renderClosable();
    await addOats();
    fireEvent.click(screen.getByText("Oats, rolled"));
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("button", { name: "Add" })).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    time.pass(400);
    await addOats();
    expect(addEntry.mutate).toHaveBeenCalledTimes(2);
  });

  // A live region that doesn't change isn't read out.
  it("empties the message while the next food is chosen, so the same food is announced again", async () => {
    const time = clock();
    mockApi();
    renderClosable();
    await addOats();
    time.pass(400);
    await userEvent.click(screen.getByText("Oats, rolled"));
    expect(status()).toHaveTextContent("");
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(status()).toHaveTextContent("Added Oats, rolled");
  });

  it("does not claim a food was added when the add failed", async () => {
    mockApi();
    const { fail } = renderClosable();
    await addOats();
    fail();
    expect(status()).toHaveTextContent("");
    expect(screen.getByRole("button", { name: "Done" })).toBeInTheDocument();
  });

  it("goes back to Search with the text kept and selected", async () => {
    mockApi();
    renderClosable();
    await userEvent.click(await screen.findByRole("tab", { name: "Search" }));
    await userEvent.type(screen.getByLabelText("Search foods"), "oats");
    await userEvent.click(await screen.findByText("Oat bar"));
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    const box = screen.getByLabelText<HTMLInputElement>("Search foods");
    expect(box).toHaveValue("oats");
    expect(box).toHaveFocus();
    expect([box.selectionStart, box.selectionEnd]).toEqual([0, 4]);
  });

  // The first food ever logged puts one in Recent, which would have moved a search there.
  it("stays on Search after the first food ever logged", async () => {
    let logged = false;
    mockApi(async () => (logged ? RECENT : []));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <AddFoodSheet open onClose={() => {}} date="2026-09-23" addEntry={{ mutate: vi.fn() } as never} />
      </QueryClientProvider>,
    );
    await userEvent.type(await screen.findByLabelText("Search foods"), "oats");
    await userEvent.click(await screen.findByText("Oat bar"));
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    logged = true;
    await act(async () => client.invalidateQueries({ queryKey: ["recents"] }));
    expect(client.getQueryData(["recents", "u1"])).toEqual(RECENT);
    // Judge only once React has rendered the new list.
    await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
    expect(screen.getByRole("tab", { name: "Search" })).toHaveAttribute("aria-selected", "true");
  });

  it("keeps the foods it had when a refresh fails", async () => {
    let fail = false;
    mockApi(async () => { if (fail) throw new Error("down"); return RECENT; });
    renderSheet();
    expect(await screen.findByText("Oats, rolled")).toBeInTheDocument();
    fail = true;
    await act(async () => lastClient.invalidateQueries({ queryKey: ["recents"] }));
    await waitFor(() => expect(lastClient.getQueryState(["recents", "u1"])?.status).toBe("error"));
    expect(screen.getByText("Oats, rolled")).toBeInTheDocument();
    expect(screen.queryByText("Couldn't load your recent foods")).toBeNull();
  });

  // The closing sheet can still be tapped, after its reset has run.
  it("opens clean after an add made while it was closing", async () => {
    mockApi();
    const addEntry = { mutate: vi.fn() };
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const ui = (open: boolean) => (
      <QueryClientProvider client={client}>
        <AddFoodSheet open={open} onClose={() => {}} date="2026-09-23" addEntry={addEntry as never} />
      </QueryClientProvider>
    );
    const { rerender } = render(ui(true));
    await userEvent.click(await screen.findByText("Oats, rolled"));
    const add = screen.getByRole("button", { name: "Add" });
    rerender(ui(false));
    fireEvent.click(add);
    expect(addEntry.mutate).toHaveBeenCalledTimes(1);
    rerender(ui(true));
    expect(await screen.findByRole("tab", { name: "Recent" })).toBeInTheDocument();
    expect(status()).toHaveTextContent("");
    expect(screen.queryByRole("button", { name: "Done" })).not.toBeInTheDocument();
  });

  it("still closes with Escape and by the backdrop", async () => {
    mockApi();
    const { onClose } = renderClosable();
    await addOats();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(document.querySelector(".fixed.inset-0")!);
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

describe("AddFoodSheet, finding a food", () => {
  it("focuses the field when Search is picked, but not when the sheet opens on Recent", async () => {
    mockApi();
    renderSheet();
    await screen.findByText("Oats, rolled");
    expect(document.activeElement?.tagName).not.toBe("INPUT");
    await userEvent.click(screen.getByRole("tab", { name: "Search" }));
    expect(screen.getByLabelText("Search foods")).toHaveFocus();
  });

  const many = (n: number): RecentFood[] =>
    Array.from({ length: n }, (_, i) => ({
      entry: { ...RECENT[0]!.entry, id: `r${i}`, name: i === 0 ? "Greek yoghurt, plain" : `Food ${i}`, calories: 100 + i },
      item: null,
    }));

  it("filters Recent by name once there are more than a handful", async () => {
    mockApi(async () => many(7));
    renderSheet();
    const box = await screen.findByLabelText("Filter recent foods");
    expect(screen.getByText("Food 3")).toBeInTheDocument();
    // The figure is drawn bare; its unit is still said.
    expect(screen.getByRole("button", { name: /^Food 3 50\sg\s*103\s*kcal$/ })).toBeInTheDocument();
    await userEvent.type(box, "PLAIN greek");
    expect(screen.getByText("Greek yoghurt, plain")).toBeInTheDocument();
    expect(screen.queryByText("Food 3")).not.toBeInTheDocument();
    await userEvent.type(box, "x");
    expect(screen.getByText("No recent foods match")).toBeInTheDocument();
  });

  it("reads out what the filter found", async () => {
    mockApi(async () => many(7));
    render(<Announcer />);
    renderSheet();
    const said = document.getElementById("announcer");
    const box = await screen.findByLabelText("Filter recent foods");
    await userEvent.type(box, "food");
    await waitFor(() => expect(said).toHaveTextContent("6 foods found"), { timeout: 2000 });
    await userEvent.type(box, "x");
    await waitFor(() => expect(said).toHaveTextContent("No matches"), { timeout: 2000 });
  });

  it("keeps the filter on Back, and clears it after an add", async () => {
    mockApi(async () => many(7));
    renderSheet();
    await userEvent.type(await screen.findByLabelText("Filter recent foods"), "greek");
    await userEvent.click(screen.getByText("Greek yoghurt, plain"));
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByLabelText("Filter recent foods")).toHaveValue("greek");
    await userEvent.click(screen.getByText("Greek yoghurt, plain"));
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(screen.getByLabelText("Filter recent foods")).toHaveValue("");
  });

  it("shows no filter over a handful of foods", async () => {
    mockApi(async () => many(6));
    renderSheet();
    await screen.findByText("Food 5");
    expect(screen.queryByLabelText("Filter recent foods")).not.toBeInTheDocument();
  });
});

/** A day with 190 kcal logged against a target of `target`. */
function mockDay(target: number | null, diary = async () => [RECENT[0]!.entry]) {
  vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
    if (path.startsWith("/api/nutrition/recents")) return RECENT as never;
    if (path.startsWith("/api/nutrition/diary")) return (await diary()) as never;
    if (path.startsWith("/api/nutrition/targets")) {
      return (target === null ? [] : [{ id: "t", effective_from: "2026-01-01", calories: target, protein_g: 150, fat_g: 70, carbs_g: 200 }]) as never;
    }
    throw new Error(`unexpected ${path}`);
  });
}

describe("AddFoodSheet, what the day has left", () => {
  it.each([
    [2400, "2,210", "kcal left"],
    [100, "90", "kcal over"],
    [null, "190", "kcal eaten"],
  ])("with a target of %s shows %s %s", async (target, figure, unit) => {
    mockDay(target);
    renderSheet();
    expect(await screen.findByText(unit)).toBeInTheDocument();
    expect(screen.getByText(unit).parentElement!.textContent).toBe(`${figure}${unit}`);
  });

  // Without the diary, "2,400 kcal left" would be a real-looking wrong number.
  it("says nothing until the diary is in", async () => {
    mockDay(2400, () => new Promise(() => {}));
    renderSheet();
    await screen.findByText("Oats, rolled");
    await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
    expect(screen.queryByText(/kcal (left|over|eaten)/)).not.toBeInTheDocument();
  });
});

describe("AddFood in a page", () => {
  it("has nothing to close, and is ready for the next food after Add", async () => {
    mockApi();
    const addEntry = { mutate: vi.fn() };
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <AddFood date="2026-09-23" addEntry={addEntry as never} />
      </QueryClientProvider>,
    );
    await userEvent.click(await screen.findByText("Oats, rolled"));
    // In sight at the foot of the column. Custom's Next isn't: it lay over the boxes it waits for.
    expect(screen.getByRole("button", { name: "Add" }).closest(".sticky")).not.toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(addEntry.mutate).toHaveBeenCalledTimes(1);
    expect(status()).toHaveTextContent("Added Oats, rolled");
    expect(screen.getByText("Oats, rolled")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Done" })).not.toBeInTheDocument();
    // Focus must not fall to the page when the Add button goes.
    expect(screen.getByRole("tab", { name: "Recent" })).toHaveFocus();
    await new Promise((done) => setTimeout(done, 500));
    await userEvent.click(screen.getByRole("tab", { name: "Custom" }));
    expect(screen.getByRole("button", { name: "Next" }).closest(".sticky")).toBeNull();
  });
});

/** A scanned packet: a 30 g label serving, and the "100 g" one behind it. */
const CRISPS = {
  id: "i9", user_id: "u1", source: "off" as const, external_id: "500", name: "Crisps", brand: null, barcode: null,
  serving_description: "1 serving (30 g)", serving_grams: 30,
  kcal_per_serving: 120, protein_per_serving: 3, fat_per_serving: 6, carbs_per_serving: 15,
  kcal_per_100g: 400, protein_per_100g: 10, fat_per_100g: 20, carbs_per_100g: 50,
  fibre_per_100g: null, sugar_per_100g: null, sat_fat_per_100g: null, salt_per_100g: null,
  fibre_per_serving: null, sugar_per_serving: null, sat_fat_per_serving: null, salt_per_serving: null,
};

describe("AddFoodSheet, re-logging a serving from Recent", () => {
  const logged = (calories: number, protein_g: number, fat_g: number, carbs_g: number): RecentFood[] => [
    {
      entry: { ...RECENT[0]!.entry, id: "e9", food_item_id: "i9", name: "Crisps", quantity: 2, unit: "serving", calories, protein_g, fat_g, carbs_g, fibre_g: null },
      item: CRISPS as never,
    },
  ];
  const reLog = async (recent: RecentFood[]) => {
    mockApi(async () => recent);
    const addEntry = renderSheet();
    await userEvent.click(await screen.findByText("Crisps"));
    return addEntry;
  };

  it.each([
    ["100 g", 800, 20, 40, 100],
    ["1 serving (30 g)", 240, 6, 12, 30],
  ])("starts on the %s serving it was logged with", async (label, calories, p, f, c) => {
    const addEntry = await reLog(logged(calories, p, f, c));
    expect(screen.getByLabelText("Servings")).toHaveValue("2");
    expect(screen.getByRole<HTMLOptionElement>("option", { name: label }).selected).toBe(true);
    expect(screen.getByText(`${calories} kcal`)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(addEntry.mutate).toHaveBeenCalledWith(expect.objectContaining({ quantity: 2, calories, carbs_g: c, food_item_id: "i9" }));
  });

  // The food's figures have changed since, or were never one of these.
  it("keeps the logged figures when no serving matches them", async () => {
    const addEntry = await reLog(logged(500, 8, 22, 60));
    expect(screen.getByText("500 kcal")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(addEntry.mutate).toHaveBeenCalledWith(
      expect.objectContaining({ quantity: 2, unit: "serving", calories: 500, protein_g: 8, fat_g: 22, carbs_g: 60, food_item_id: "i9" }),
    );
  });
});

describe("AddFoodSheet, a typed-in food", () => {
  const typeWrap = async (weight: string) => {
    await userEvent.click(screen.getByRole("tab", { name: "Custom" }));
    await userEvent.type(screen.getByLabelText("Name"), "Wrap");
    await userEvent.click(screen.getByRole("button", { name: "Per serving" }));
    await userEvent.type(screen.getByLabelText("Weight (g, optional)"), weight);
    await userEvent.type(screen.getByLabelText("Calories (kcal)"), "300");
  };

  it.each([
    ["6000", "Up to 5,000 g"],
    ["abc", "Numbers only"],
  ])("refuses a serving weight of %s at the field", async (weight, why) => {
    mockApi();
    renderSheet();
    await typeWrap(weight);
    const box = screen.getByLabelText("Weight (g, optional)");
    expect(box).toHaveAttribute("aria-invalid", "true");
    expect(box).toHaveAccessibleDescription(why);
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    await userEvent.clear(box);
    expect(box).not.toHaveAttribute("aria-invalid");
    expect(screen.getByRole("button", { name: "Next" })).toBeEnabled();
  });

  // Next went grey and nothing said why.
  it("says how far a figure may go, and won't drop one it can't read", async () => {
    mockApi();
    renderSheet();
    await typeWrap("80");
    const kcal = screen.getByLabelText("Calories (kcal)");
    await userEvent.type(kcal, "999");
    expect(kcal).toHaveAccessibleDescription("Up to 20,000 kcal");
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    await userEvent.clear(kcal);
    await userEvent.type(kcal, "300");
    expect(screen.getByRole("button", { name: "Next" })).toBeEnabled();
    // Folded away or not, a figure that would be left out holds the food back.
    await userEvent.type(screen.getByLabelText("Fibre (g)"), "2..5");
    expect(screen.getByLabelText("Fibre (g)")).toHaveAccessibleDescription("Numbers only");
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  });

  const saveWrap = async () => {
    mockApi();
    let fail!: () => void;
    const addEntry = renderSheet({
      mutate: vi.fn((_input: unknown, options?: { onError?: () => void }) => void (fail = () => options?.onError?.())),
      isPending: false,
    });
    await typeWrap("80");
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(addEntry.mutate).toHaveBeenCalledTimes(1);
    return () => act(() => fail());
  };

  it("keeps what was typed when the save fails", async () => {
    const fail = await saveWrap();
    fail();
    expect(screen.getByLabelText("Name")).toHaveValue("Wrap");
    expect(screen.getByLabelText("Weight (g, optional)")).toHaveValue("80");
    expect(screen.getByLabelText("Calories (kcal)")).toHaveValue("300");
  });

  it("is blank again after an add", async () => {
    await saveWrap();
    expect(screen.getByLabelText("Name")).toHaveValue("");
  });

  it("keeps what was typed on Back from the amount step", async () => {
    mockApi();
    renderSheet();
    await typeWrap("80");
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByLabelText("Name")).toHaveValue("Wrap");
  });
});

/** Rolled oats logged before, at 50 g: the food the UK table lists as 11-800. */
const OATS_BEFORE: RecentFood = {
  entry: RECENT[0]!.entry,
  item: { ...CRISPS, id: "i1", source: undefined, external_source: "cofid", external_id: "11-800", name: "Oats, rolled", serving_description: null,
    serving_grams: null, kcal_per_serving: null, protein_per_serving: null, fat_per_serving: null, carbs_per_serving: null, kcal_per_100g: 380 } as never,
};

describe("AddFoodSheet, a search of one's own foods", () => {
  const search = async (words: string) => {
    await userEvent.click(await screen.findByRole("tab", { name: "Search" }));
    await userEvent.type(screen.getByLabelText("Search foods"), words);
  };

  it("puts a food logged before first, once, and opens it at its last amount", async () => {
    mockApi(undefined, async () => [OATS_BEFORE]);
    renderSheet();
    await search("oat");
    await screen.findByText("Oat bar");
    const rows = screen.getAllByRole("button").map((b) => b.textContent).filter((t) => t?.includes("kcal"));
    expect(rows).toEqual(["Oats, rolled 50\u00a0g190 kcal", "Oat bar Brand380 kcal/100 g"]);
    await userEvent.click(screen.getByText("Oats, rolled"));
    expect(screen.getByLabelText("Amount (g)")).toHaveValue("50");
  });

  // Open Food Facts can take seconds, and one's own foods are most of what is looked for.
  it("shows them while the rest is still being looked up", async () => {
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
      if (path.startsWith("/api/food/search")) return new Promise(() => {}) as never;
      if (path.startsWith("/api/nutrition/recents")) return [OATS_BEFORE] as never;
      throw new Error(`unexpected ${path}`);
    });
    renderSheet();
    await search("oat");
    expect(await screen.findByText("Oats, rolled")).toBeInTheDocument();
    expect(screen.getByRole("status", { name: "Searching" })).toBeInTheDocument();
  });

  it("holds the rest back until they are in, so no row moves from under a finger", async () => {
    let arrive!: () => void;
    mockApi(undefined, () => new Promise((resolve) => (arrive = () => resolve([OATS_BEFORE]))));
    renderSheet();
    await search("oat");
    await waitFor(() => expect(lastClient.getQueryState(["foodSearch", "u1", "oat"])?.status).toBe("success"));
    await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
    expect(screen.queryByText("Oat bar")).not.toBeInTheDocument();
    await act(async () => arrive());
    expect(await screen.findByText("Oat bar")).toBeInTheDocument();
  });

  it("still lists the rest when they can't be read", async () => {
    mockApi(undefined, () => Promise.reject(new apiModule.ApiError(500, "boom")));
    renderSheet();
    await search("oat");
    expect(await screen.findByText("Oat bar")).toBeInTheDocument();
    expect(screen.getByText("Oats, rolled")).toBeInTheDocument();
  });
});

describe("AddFoodSheet, the amount", () => {
  const pick = async () => {
    await userEvent.click(await screen.findByText("Oats, rolled"));
    return screen.getByLabelText("Amount (g)");
  };
  const type = async (box: HTMLElement, text: string) => {
    await userEvent.clear(box);
    await userEvent.type(box, text);
  };

  // It only went grey and said "Enter an amount".
  it.each([
    ["1000000", "Up to 100,000 g"],
    ["15o", "Numbers only"],
    // 380 kcal per 100 g.
    ["6000", "Too much for one entry"],
  ])("says why %s can't be added", async (text, why) => {
    mockApi();
    renderSheet();
    const box = await pick();
    await type(box, text);
    expect(box).toHaveAccessibleDescription(why);
    expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();
    await type(box, "60");
    expect(box).not.toHaveAttribute("aria-invalid");
    expect(screen.getByRole("button", { name: "Add" })).toBeEnabled();
  });

  // The row that was pressed has gone, and the keyboard's place with it.
  it("moves the focus to the food's name, and on a desktop to the amount", async () => {
    mockApi();
    renderSheet();
    await pick();
    expect(screen.getByRole("heading", { name: "Oats, rolled" })).toHaveFocus();
    cleanup();
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }));
    try {
      renderSheet();
      expect(await pick()).toHaveFocus();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

// Yesterday's porridge, added at four in the afternoon, was filed under Snacks.
describe("AddFoodSheet, on a day gone by", () => {
  const at = (time: string) => new Date(`2026-09-23T${time}:00`).toISOString();
  const addAt = async (time?: string) => {
    await userEvent.click(await screen.findByText("Oats, rolled"));
    if (time) fireEvent.change(screen.getByLabelText(/^Time/), { target: { value: time } });
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
  };

  it("asks when it was eaten, and starts the next food from there", async () => {
    const time = clock();
    mockApi();
    const addEntry = renderSheet(undefined, true);
    await addAt("08:15");
    expect(addEntry.mutate).toHaveBeenLastCalledWith(expect.objectContaining({ date: "2026-09-23", logged_at: at("08:15") }));
    time.pass(400);
    await addAt();
    expect(addEntry.mutate).toHaveBeenCalledTimes(2);
    expect(addEntry.mutate).toHaveBeenLastCalledWith(expect.objectContaining({ logged_at: at("08:15") }));
  });

  it("starts from the time now, and won't add with none", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 8, 25, 16, 5) });
    try {
      mockApi();
      renderSheet(undefined, true);
      await userEvent.click(await screen.findByText("Oats, rolled"));
      expect(screen.getByLabelText(/^Time/)).toHaveValue("16:05");
      fireEvent.change(screen.getByLabelText(/^Time/), { target: { value: "" } });
      expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("starts from the time now on the day itself, and leaves it to the server", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 8, 23, 16, 5) });
    try {
      mockApi();
      const addEntry = renderSheet();
      await userEvent.click(await screen.findByText("Oats, rolled"));
      expect(screen.getByLabelText(/^Time/)).toHaveValue("16:05");
      await userEvent.click(screen.getByRole("button", { name: "Add" }));
      expect(addEntry.mutate.mock.calls[0]![0]).not.toHaveProperty("logged_at");
    } finally {
      vi.useRealTimers();
    }
  });

  // Lunch, logged at four. What comes after it is a snack, not more lunch.
  it("sends a time given on the day itself, and starts the next food from now again", async () => {
    const time = clock();
    mockApi();
    const addEntry = renderSheet();
    await addAt("13:00");
    expect(addEntry.mutate).toHaveBeenLastCalledWith(expect.objectContaining({ logged_at: at("13:00") }));
    time.pass(400);
    await addAt();
    expect(addEntry.mutate).toHaveBeenCalledTimes(2);
    expect(addEntry.mutate.mock.calls[1]![0]).not.toHaveProperty("logged_at");
  });
});
