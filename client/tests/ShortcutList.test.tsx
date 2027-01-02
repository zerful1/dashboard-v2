import { describe, it, expect, vi, afterEach } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Goal, HabitSummary, NutritionTarget, SplitConfig, TimeOff } from "@dashboard/shared";
import { ShortcutList } from "../src/features/settings/ShortcutList";
import * as apiModule from "../src/lib/api";
import { ApiError } from "../src/lib/api";

vi.mock("@/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }),
}));

const TODAY = "2026-10-16";
const SPLIT: SplitConfig = {
  days: [{ day_type: 1, label: "Push" }, { day_type: 2, label: "Pull" }],
  week: [1, 2, "rest", 1, 2, 1, "rest"],
};
const target = (effective_from: string): NutritionTarget => ({
  id: "t", user_id: "u1", effective_from, goal_mode: "cut", calories: 2402, protein_g: 180, fat_g: 80, carbs_g: 200, created_at: "",
});
const GOALS: Goal[] = [{ id: "g", user_id: "u1", kind: "weight", exercise_name: null, target_kg: 78, start_kg: 80, created_at: "" }];
const HABITS = [{ id: "h1" }, { id: "h2" }] as HabitSummary[];

const spell = (id: string, start_date: string, end_date: string, reason: string | null = null): TimeOff => ({ id, user_id: "u1", start_date, end_date, reason, created_at: "" });

/** By path, longest prefix first. `split: null` never answers; `"fail"` answers 500. */
function mockApi({ split = SPLIT as SplitConfig | null | "fail", targets = [target("2026-06-09")], off = [] as TimeOff[] | "fail" } = {}) {
  const sent: unknown[] = [];
  vi.spyOn(apiModule, "api").mockImplementation(async (path: string, init?: RequestInit) => {
    if (path.startsWith("/api/time-off")) {
      if (off === "fail") throw new ApiError(500, "Server error");
      if (!init?.method) return off as never;
      const body = JSON.parse(init.body as string) as TimeOff;
      sent.push([path, init.method, body]);
      return { ...spell("new", body.start_date, body.end_date, body.reason) } as never;
    }
    if (path.startsWith("/api/split")) {
      if (split === "fail") throw new ApiError(500, "Server error");
      return (split ?? new Promise(() => {})) as never;
    }
    if (path.startsWith("/api/nutrition/targets")) return targets as never;
    if (path.startsWith("/api/goals")) return GOALS as never;
    if (path.startsWith("/api/habits")) return HABITS as never;
    throw new Error(`unexpected ${path}`);
  });
  return sent;
}

function renderList() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <ShortcutList today={TODAY} />
      </QueryClientProvider>
    </MemoryRouter>,
  );
  return client;
}

afterEach(() => vi.restoreAllMocks());

describe("ShortcutList", () => {
  it("links each row to where it is changed", async () => {
    mockApi();
    renderList();
    expect(await screen.findByRole("link", { name: /Gym split/ })).toHaveAttribute("href", "/gym?open=split");
    expect(screen.getByRole("link", { name: /Food targets/ })).toHaveAttribute("href", "/nutrition?open=targets");
    expect(screen.getByRole("link", { name: /Goals/ })).toHaveAttribute("href", "/insights?open=goals");
    expect(screen.getByRole("link", { name: /Habits/ })).toHaveAttribute("href", "/habits");
  });

  it("shows each current value", async () => {
    mockApi();
    renderList();
    expect(await screen.findByText("5 days, rest Wed and Sun")).toBeInTheDocument();
    expect(await screen.findByText("2,402 kcal, 180 g protein")).toBeInTheDocument();
    expect(await screen.findByText("78 kg")).toBeInTheDocument();
    expect(await screen.findByText("2 habits")).toBeInTheDocument();
  });

  // An index, not a table: a dotted leader joins each name to its value, and is not read out.
  it("draws a leader, not a hairline, and keeps the leader silent", async () => {
    mockApi();
    renderList();
    await screen.findByText("2 habits");
    const link = screen.getByRole("link", { name: "Habits 2 habits" });
    expect(link.querySelector("[aria-hidden=true]")).toHaveClass("border-dotted");
    for (const row of [link, link.parentElement!, link.closest("ul")!]) expect(row.className).not.toMatch(/border|divide/);
  });

  // useSplit answers DEFAULT_SPLIT until the real one loads.
  it("leaves a value blank while it loads, never the default split's", async () => {
    mockApi({ split: null });
    renderList();
    // The others arrive; the split's row still says only its name.
    expect(await screen.findByText("2 habits")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Gym split/ })).toHaveTextContent(/^Gym split$/);
  });

  // The same trap after a failure: the default split stands in and reads as real.
  it("leaves the split's value blank when it failed to load", async () => {
    mockApi({ split: "fail" });
    const client = renderList();
    // Blank while loading too, so wait for the failure itself before looking.
    await waitFor(() => expect(client.getQueryState(["split", "u1"])?.status).toBe("error"));
    expect(await screen.findByText("2 habits")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Gym split/ })).toHaveTextContent(/^Gym split$/);
  });

  it("says the time off booked next, and that there is none", async () => {
    mockApi({ off: [spell("a", "2026-08-08", "2026-08-16"), spell("b", "2026-12-24", "2026-12-28"), spell("c", "2026-11-02", "2026-11-06")] });
    renderList();
    expect(await screen.findByRole("button", { name: "Time off 2–6 Nov" })).toBeInTheDocument();
  });

  // A failure read as "None booked" would be a claim about days it never saw.
  it("leaves the time off blank when it failed to load", async () => {
    mockApi({ off: "fail" });
    const client = renderList();
    await waitFor(() => expect(client.getQueryState(["timeOff", "u1"])?.status).toBe("error"));
    expect(await screen.findByText("2 habits")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Time off/ })).toHaveTextContent(/^Time off$/);
  });

  // It could be booked only behind the map's button, which nothing says.
  it("books time off from here, in a sheet, and gives the focus back", async () => {
    const sent = mockApi();
    renderList();
    const row = await screen.findByRole("button", { name: "Time off None booked" });
    await userEvent.click(row);
    const sheet = within(screen.getByRole("dialog", { name: "Time off" }));
    expect(sheet.getByRole("heading", { name: "Add time off" })).toHaveFocus();
    expect(sheet.queryByRole("button", { name: "Cancel" })).toBeNull();
    expect(sheet.getByLabelText("From")).toHaveValue(TODAY);
    fireEvent.change(sheet.getByLabelText("To"), { target: { value: "2026-10-20" } });
    await userEvent.type(sheet.getByLabelText("What for, if you like"), "Spain");
    await userEvent.click(sheet.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sent).toEqual([["/api/time-off", "POST", { start_date: TODAY, end_date: "2026-10-20", reason: "Spain" }]]));
    await waitFor(() => expect(row).toHaveFocus());
  });

  it("reads Not set for a target that starts after today", async () => {
    mockApi({ targets: [target("2026-10-20")] });
    renderList();
    expect(await screen.findByText("Not set")).toBeInTheDocument();
  });
});
