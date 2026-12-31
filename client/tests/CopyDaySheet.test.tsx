import { describe, it, expect, vi, afterEach } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CopyDaySheet } from "../src/features/nutrition/CopyDaySheet";
import { prettyDate } from "../src/lib/dates";
import * as apiModule from "../src/lib/api";

vi.mock("@/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }),
}));

const row = (id: string) => ({
  id, user_id: "u1", date: "2026-09-22", logged_at: "", food_item_id: null, name: id, quantity: 1, unit: "serving",
  calories: 100, protein_g: 0, fat_g: 0, carbs_g: 0, fibre_g: null, sugar_g: null, sat_fat_g: null, salt_g: null,
});

function mockDiary(byDate: Record<string, unknown[]>) {
  vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
    const date = new URL(path, "http://x").searchParams.get("date") ?? "";
    return (byDate[date] ?? []) as never;
  });
}

function renderSheet(copy = { mutate: vi.fn(), isPending: false }) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <CopyDaySheet open onClose={() => {}} to="2026-09-23" today="2026-09-23" copy={copy as never} />
    </QueryClientProvider>,
  );
  return copy;
}

afterEach(() => vi.restoreAllMocks());

describe("CopyDaySheet", () => {
  it("offers yesterday's foods, and copies them", async () => {
    mockDiary({ "2026-09-22": [row("a"), row("b")] });
    const copy = renderSheet();
    const button = await screen.findByRole("button", { name: "Copy 2 foods" });
    await userEvent.click(button);
    expect(copy.mutate).toHaveBeenCalledWith({ from: "2026-09-22", to: "2026-09-23" }, expect.anything());
  });

  it("lists what the button would copy, meal by meal", async () => {
    mockDiary({ "2026-09-22": [{ ...row("porridge"), logged_at: at(8) }, { ...row("curry"), logged_at: at(19) }] });
    renderSheet();
    const listed = () => screen.getAllByRole("listitem").map((li) => li.textContent?.replaceAll("\u00a0", " "));
    await waitFor(() => expect(listed()).toEqual(["porridge 1 serving100", "curry 1 serving100"]));
    await userEvent.click(screen.getByRole("button", { name: "Dinner" }));
    expect(listed()).toEqual(["curry 1 serving100"]);
  });

  // Unmarked, an Arabic name takes the amount beside it along: its figure at one end and its "g" at the other.
  it("sets each name apart from the amount beside it", async () => {
    mockDiary({ "2026-09-22": [{ ...row("خبز"), logged_at: at(8) }] });
    renderSheet();
    expect((await screen.findByText("خبز")).tagName).toBe("BDI");
  });

  // It sat there with nothing but a grey button: not empty, and no word of what was wrong.
  it("says when that day couldn't be loaded, and tries again", async () => {
    let down = true;
    vi.spyOn(apiModule, "api").mockImplementation(async () => {
      if (down) throw new Error("down");
      return [row("a")] as never;
    });
    renderSheet();
    expect(await screen.findByText("Couldn't load that day")).toBeInTheDocument();
    expect(screen.queryByText(/Nothing logged/)).toBeNull();
    down = false;
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("button", { name: "Copy 1 food" })).toBeEnabled();
    expect(screen.queryByText("Couldn't load that day")).toBeNull();
  });

  const at = (h: number) => new Date(2026, 8, 22, h).toISOString();
  const meals = [
    { ...row("a"), logged_at: at(8) }, { ...row("b"), logged_at: at(12) }, { ...row("c"), logged_at: at(13) },
  ];

  it("copies one meal by its entries' ids", async () => {
    mockDiary({ "2026-09-22": meals });
    const copy = renderSheet();
    await userEvent.click(await screen.findByRole("button", { name: "Lunch" }));
    expect(screen.getByRole("button", { name: "Lunch" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: /^Copy 2 foods/ }));
    expect(copy.mutate).toHaveBeenCalledWith({ from: "2026-09-22", to: "2026-09-23", ids: ["b", "c"] }, expect.anything());
  });

  it("offers only the meals on that day, with the whole day chosen, and sends no ids for it", async () => {
    mockDiary({ "2026-09-22": meals });
    const copy = renderSheet();
    const choices = within(await screen.findByRole("group", { name: "What to copy" }));
    expect(choices.getAllByRole("button").map((b) => b.textContent)).toEqual(["Whole day", "Breakfast", "Lunch"]);
    expect(choices.getByRole("button", { name: "Whole day" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(choices.getByRole("button", { name: "Lunch" }));
    await userEvent.click(choices.getByRole("button", { name: "Whole day" }));
    await userEvent.click(screen.getByRole("button", { name: /^Copy 3 foods/ }));
    expect(copy.mutate.mock.calls[0]![0]).not.toHaveProperty("ids");
  });

  // A meal picked for one day, or one opening, would otherwise quietly narrow the next copy.
  it("goes back to the whole day on another day, and when reopened", async () => {
    mockDiary({ "2026-09-22": meals, "2026-09-21": meals });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const ui = (open: boolean) => (
      <QueryClientProvider client={client}>
        <CopyDaySheet open={open} onClose={() => {}} to="2026-09-23" today="2026-09-23" copy={{ mutate: vi.fn(), isPending: false } as never} />
      </QueryClientProvider>
    );
    const { rerender } = render(ui(true));
    await userEvent.click(await screen.findByRole("button", { name: "Lunch" }));
    fireEvent.change(screen.getByLabelText(/^Change date/), { target: { value: "2026-09-21" } });
    expect(await screen.findByRole("button", { name: "Copy 3 foods" })).toBeEnabled();

    await userEvent.click(screen.getByRole("button", { name: "Lunch" }));
    rerender(ui(false));
    rerender(ui(true));
    expect(await screen.findByRole("button", { name: "Copy 3 foods" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Whole day" })).toHaveAttribute("aria-pressed", "true");
  });

  // The server has no such id, and would refuse the lot.
  it("leaves a food still saving out of a meal", async () => {
    mockDiary({
      "2026-09-22": [...meals, { ...row("optimistic-1"), logged_at: at(12) }, { ...row("optimistic-2"), logged_at: at(20) }],
    });
    const copy = renderSheet();
    await userEvent.click(await screen.findByRole("button", { name: "Lunch" }));
    expect(screen.queryByRole("button", { name: "Dinner" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^Copy 2 foods/ }));
    expect(copy.mutate.mock.calls[0]![0].ids).toEqual(["b", "c"]);
  });

  // Nothing to copy, or a copy already on its way.
  it("cannot copy an empty day", async () => {
    mockDiary({});
    renderSheet();
    await waitFor(() => expect(screen.getByText(`Nothing logged on ${prettyDate("2026-09-22")}.`)).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Copy" })).toBeDisabled();
  });

  // A day that failed to load is unknown, not empty.
  it("does not call a day it could not read empty", async () => {
    const calls: string[] = [];
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
      calls.push(path);
      throw new Error("offline");
    });
    renderSheet();
    await waitFor(() => expect(calls.length).toBeGreaterThan(0));
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText(/Nothing logged/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy" })).toBeDisabled();
  });

  it("cannot copy twice while a copy is in flight", async () => {
    mockDiary({ "2026-09-22": [row("a")] });
    renderSheet({ mutate: vi.fn(), isPending: true });
    await waitFor(() => expect(screen.getByRole("button", { name: /Copy 1 food/ })).toBeDisabled());
  });
});
