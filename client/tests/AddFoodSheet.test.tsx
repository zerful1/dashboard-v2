import { describe, it, expect, vi, afterEach } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AddFoodSheet } from "../src/features/nutrition/AddFoodSheet";
import * as apiModule from "../src/lib/api";
import type { FoodSearchResult, RecentFood } from "@dashboard/shared";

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

function mockApi(recent: () => Promise<RecentFood[]> = async () => RECENT) {
  const calls: string[] = [];
  vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
    calls.push(path);
    if (path.startsWith("/api/food/search")) return SEARCH as never;
    if (path.startsWith("/api/nutrition/recents")) return (await recent()) as never;
    throw new Error(`unexpected ${path}`);
  });
  return calls;
}

let lastClient: QueryClient;
function renderSheet(addEntry = { mutate: vi.fn(), isPending: false }) {
  lastClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={lastClient}>
      <AddFoodSheet open onClose={() => {}} date="2026-09-23" addEntry={addEntry as never} />
    </QueryClientProvider>,
  );
  return addEntry;
}

afterEach(() => {
  vi.restoreAllMocks();
  Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
});

describe("AddFoodSheet", () => {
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
    await userEvent.click(await screen.findByText("Heinz Beans"));
    expect(await screen.findByText("Open Food Facts has no nutrition for that product")).toBeInTheDocument();
    // A new search's results don't carry the old failure.
    await userEvent.clear(screen.getByLabelText("Search foods"));
    await userEvent.type(screen.getByLabelText("Search foods"), "oats");
    await screen.findByText("Oat bar");
    expect(screen.queryByText("Open Food Facts has no nutrition for that product")).toBeNull();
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
    );
  });

  it("credits the food data", () => {
    mockApi();
    renderSheet();
    expect(screen.getByText(/Open Food Facts \(ODbL\)/)).toBeInTheDocument();
    expect(screen.getByText(/Open Government Licence v3\.0/)).toBeInTheDocument();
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

  // The search text was lost on Back from the amount step.
  it("keeps the search text when stepping back from the amount step", async () => {
    mockApi();
    renderSheet();
    await userEvent.click(await screen.findByRole("tab", { name: "Search" }));
    await userEvent.type(screen.getByLabelText("Search foods"), "oats");
    await userEvent.click(await screen.findByText("Oat bar"));
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByLabelText("Search foods")).toHaveValue("oats");
  });
});
