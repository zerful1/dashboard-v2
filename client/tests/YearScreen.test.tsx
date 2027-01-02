import { useState } from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { toast } from "sonner";
import type { TimeOff } from "@dashboard/shared";
import { YearScreen } from "../src/features/year/YearScreen";
import { MapTabs, type Zoom } from "../src/layout/MapTabs";
import { createQueryClient } from "../src/lib/queryClient";
import * as apiModule from "../src/lib/api";
import { ApiError } from "../src/lib/api";
import { rangeLabel } from "../src/lib/dates";

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), dismiss: vi.fn() }) }));
vi.mock("@/auth/AuthProvider", () => ({ useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }) }));

const weighIn = (date: string, weight_kg: number) => ({ id: `w-${date}`, user_id: "u1", date, weight_kg, notes: null, created_at: "" });
const session = { id: "s1", user_id: "u1", date: "2026-08-24", day_type: 2, day_name: "Pull", notes: null, created_at: "", lifts: 5, sets: 15, volume_kg: 7173.4 };
const holiday: TimeOff = { id: "off1", user_id: "u1", start_date: "2026-08-08", end_date: "2026-08-16", reason: "Holiday", created_at: "" };
const record = (date: string, exercise_name: string, weightKg: number, previousKg: number) => ({ date, exercise_name, heaviest: { weightKg, reps: 10, previousKg } });
type Call = [path: string, method: string, body: unknown];

/** By path, longest prefix first. Time off is kept, so a save shows in the refetch. */
function mockApi({
  empty = false, down = "", refuse = false, spells = [holiday], records = [record("2026-08-21", "Lat Pulldown", 72.5, 70)],
  sessions = [session], detail = [] as object[], weights = [weighIn("2026-08-24", 80.3), weighIn("2026-08-10", 81), weighIn("2026-01-05", 88.7)],
} = {}) {
  let off = spells;
  const calls: Call[] = [];
  vi.spyOn(apiModule, "api").mockImplementation(async (path: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push([path, method, body]);
    if (down && path.startsWith(down)) throw new ApiError(400, "down");
    if (path.startsWith("/api/time-off")) {
      if (method === "GET") return (empty ? [] : off) as never;
      if (refuse) throw new ApiError(409, "Some of those days are already time off");
      if (method === "DELETE") return void (off = off.filter((o) => !path.endsWith(o.id))) as never;
      const id = method === "PUT" ? path.split("/").pop()! : "off2";
      const saved = { id, user_id: "u1", created_at: "", ...body };
      off = [...off.filter((o) => o.id !== id), saved];
      return saved as never;
    }
    if (path.startsWith("/api/workouts/session-detail")) return { sets: detail, cardio: [] } as never;
    if (path.startsWith("/api/insights/records")) return (empty ? [] : records) as never;
    if (path.startsWith("/api/year")) return (empty ? { sessions: [], food: [], habits: [] } : { sessions, food: [{ date: "2026-08-24", calories: 2034.4 }], habits: [{ date: "2026-08-24", done: 2 }] }) as never;
    if (path.startsWith("/api/habits")) return Array.from({ length: 3 }, (_, i) => ({ id: `h${i}`, created: "2026-01-01", recent: [], streak: 0, per_week: null })) as never;
    if (path.startsWith("/api/weight")) return (empty ? [] : weights) as never;
    throw new Error(`unmocked path: ${path}`);
  });
  return calls;
}

function Where() {
  const { pathname, state } = useLocation();
  return <p data-testid="where">{JSON.stringify([pathname, state])}</p>;
}
function Screen({ onClose, first, wide }: { onClose: () => void; first: string | null; wide: boolean }) {
  const [zoom, setZoom] = useState<Zoom>("year");
  const [flying, setFlying] = useState(false);
  const [day, setDay] = useState<string | null>(first);
  const view = wide ? { w: 1920, h: 1080 } : { w: 390, h: 844 };
  return <YearScreen view={view} wide={wide} zoom={zoom} onZoom={setZoom} flying={flying} onFly={setFlying} day={day} onDay={setDay} onClose={onClose} />;
}
function show(first: string | null = null, wide = false) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 7, 25, 12)); // Tue 2026-08-25
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter>
        <Routes>
          <Route path="*" element={<Where />} />
        </Routes>
        <Screen onClose={onClose} first={first} wide={wide} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return onClose;
}
const heading = () => screen.findByRole("heading", { level: 2 });
const where = () => JSON.parse(screen.getByTestId("where").textContent!) as [string, unknown];

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("the year on the map", () => {
  it("opens on yesterday, with its weigh-in, workout, food and habits, and the year's totals", async () => {
    mockApi();
    show();
    expect(await heading()).toHaveTextContent("Monday 24 August");
    expect(screen.getByText("80.3")).toBeInTheDocument();
    expect(screen.getByText("15 sets, 7,173 kg")).toBeInTheDocument();
    expect(screen.getByText("2,034")).toBeInTheDocument();
    expect(await screen.findByText("2 of 3 habits")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("2026");
    expect(screen.getByText("workout").parentElement).toHaveTextContent("1 workout");
    expect(screen.getByText("−8.4")).toBeInTheDocument();
  });

  // The second of a day's workouts was nowhere on the map.
  it("names every workout of a day, the longer first, over what they come to", async () => {
    const second = { ...session, id: "s2", day_type: 4, day_name: "Lower", sets: 20, volume_kg: 9000 };
    mockApi({ sessions: [session, second] });
    show();
    await heading();
    expect(screen.getByRole("heading", { level: 3 })).toHaveTextContent("Lower and Pull");
    expect(screen.getByText("35 sets, 16,173 kg")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Lower" }));
    expect(where()).toEqual(["/gym", { session: second }]);
  });

  // From one weigh-in to another it can be a kilo or two out: here it said −6.4.
  it("measures the year's change from the first week's average to the last one's", async () => {
    mockApi({ weights: [weighIn("2026-08-24", 82.3), weighIn("2026-08-20", 80.3), weighIn("2026-01-08", 88.1), weighIn("2026-01-05", 88.7)] });
    show();
    await heading();
    expect(screen.getByText("−7.1")).toBeInTheDocument();
  });

  it("says nothing of a change while the first week is still the last", async () => {
    mockApi({ weights: [weighIn("2026-08-24", 80.3), weighIn("2026-08-20", 81)] });
    show();
    await heading();
    expect(screen.queryByText(/^[−+]\d/)).toBeNull();
  });

  // A long weekday beside the two arrows is wider than the panel.
  // Going from day to day only the date was read out, which on its own says nothing.
  it("says with the date what the day holds", async () => {
    mockApi();
    show();
    await waitFor(async () => expect(await heading()).toHaveTextContent(/^Monday 24 August, 80\.3 kg, Pull$/));
    expect((await heading()).querySelector(".sr-only")).toHaveTextContent("80.3 kg, Pull");
  });

  it("shortens the weekday on a desktop, however wide", async () => {
    mockApi();
    show(null, true);
    expect(await heading()).toHaveTextContent(/^Mon 24 August\b/);
  });

  // Added weight is not a weight lifted: 40 kg hung from the hips read as better than 30 kg on the machine.
  it("shows each lift's best set as Gym does, a weighted one before a bodyweight one", async () => {
    const set = (id: string, exercise_name: string, weight_kg: number, is_bodyweight = false) => ({ id, exercise_name, weight_kg, reps: 8, reps_left: null, reps_right: null, is_bodyweight });
    mockApi({ detail: [set("1", "Dips", 40, true), set("2", "Row", 60), set("3", "Dips", 30), set("4", "Row", 65)] });
    show(null, true);
    const items = await screen.findAllByRole("listitem");
    expect(items.map((li) => li.textContent)).toEqual(["Dips30 × 8", "Row65 × 8"]);
  });

  it("moves by a day or a week with the arrow keys, and stops at today", async () => {
    mockApi();
    show();
    await heading();
    const map = screen.getByRole("application", { name: /whole year/i });
    // With large text what the day holds is below the screen.
    const shown = vi.fn();
    (await heading()).closest<HTMLElement>(".border-t")!.scrollIntoView = shown;
    fireEvent.keyDown(map, { key: "ArrowUp" });
    expect(shown).toHaveBeenCalledWith({ block: "nearest" });
    expect(await heading()).toHaveTextContent("Today");
    expect(screen.getByRole("button", { name: "Day after" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText("Not trained yet")).toBeInTheDocument();
    fireEvent.keyDown(map, { key: "ArrowDown" });
    expect(await heading()).toHaveTextContent("Tuesday 18 August");
    expect(screen.getByText("No workout")).toBeInTheDocument();
    // Alt and Left goes back a page: the map leaves it alone.
    expect(fireEvent.keyDown(map, { key: "ArrowLeft", altKey: true })).toBe(true);
    expect(await heading()).toHaveTextContent("Tuesday 18 August");
  });

  it("says what a peak was, and what a day off was for", async () => {
    mockApi();
    show("2026-08-21");
    // The weight and its reps stay on one line.
    expect((await screen.findByText("Lat Pulldown 72.5 × 10")).textContent).toBe("Lat Pulldown 72.5\u00a0×\u00a010");
    expect(screen.getByText("August's biggest record")).toBeInTheDocument();
    const map = screen.getByRole("application", { name: /whole year/i });
    for (let i = 0; i < 2; i++) fireEvent.keyDown(map, { key: "ArrowDown" });
    fireEvent.keyDown(map, { key: "ArrowRight" });
    expect(await heading()).toHaveTextContent("Saturday 8 August");
    expect(screen.getByRole("heading", { level: 3 })).toHaveTextContent("Holiday");
    expect(screen.getByRole("button", { name: "Edit time off" })).toBeInTheDocument();
  });

  // A lift named in July makes way in August for one that went up by less.
  it("calls a record the month's biggest only when it is", async () => {
    mockApi({ records: [record("2026-07-20", "Lat Pulldown", 70, 65), record("2026-08-21", "Lat Pulldown", 77.5, 70), record("2026-08-21", "Squat", 101, 100)] });
    show("2026-08-21");
    expect(await screen.findByText("Squat 101 × 10")).toBeInTheDocument();
    expect(screen.getByText("a new record")).toBeInTheDocument();
    expect(screen.queryByText(/biggest/)).toBeNull();
  });

  it("opens a day's own page from what it shows", async () => {
    mockApi();
    const onClose = show();
    await heading();
    await userEvent.click(screen.getByRole("button", { name: "Weigh-in" }));
    expect(onClose).toHaveBeenCalled();
    expect(where()).toEqual(["/weight", { weighIn: weighIn("2026-08-24", 80.3) }]);
    await userEvent.click(screen.getByRole("button", { name: "Pull" }));
    expect(where()).toEqual(["/gym", { session }]);
    await userEvent.click(screen.getByRole("button", { name: "Food" }));
    expect(where()).toEqual(["/nutrition", { day: "2026-08-24" }]);
  });

  it("has a way to start when there is nothing to draw", async () => {
    mockApi({ empty: true });
    show();
    expect(await screen.findByRole("heading", { name: "No land yet" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Log a weigh-in" }));
    expect(where()[0]).toBe("/weight");
  });

  // Without the weigh-ins it said "No land yet", to someone with a year of them.
  it.each(["/api/year", "/api/weight"])("says so when %s can't be loaded, not that it is empty", async (down) => {
    mockApi({ down });
    show();
    expect(await screen.findByText("Couldn't load your year", undefined, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByText("No land yet")).not.toBeInTheDocument();
  });
});

describe("the map's tabs", () => {
  const tabs = () =>
    render(
      <QueryClientProvider client={createQueryClient()}>
        <MapTabs days onDays={() => {}} zoom="year" onZoom={() => {}} flying={false} onFly={() => {}} />
      </QueryClientProvider>,
    );

  it("offers a closer look at the land", async () => {
    mockApi();
    tabs();
    expect(await screen.findByRole("tab", { name: "Weeks" })).toBeInTheDocument();
  });

  // Year and Weeks both drew nothing on an account with no days in it.
  it("offers none where there is no land", async () => {
    mockApi({ empty: true });
    tabs();
    await waitFor(() => expect(screen.queryByRole("tab", { name: "Weeks" })).toBeNull());
    expect(screen.getByRole("tab", { name: "Days" })).toBeInTheDocument();
  });
});

describe("time off", () => {
  it("is added from a day, the dates put in order", async () => {
    const calls = mockApi();
    show();
    await heading();
    await userEvent.click(screen.getByRole("button", { name: "Add time off" }));
    expect(screen.getByLabelText("From")).toHaveValue("2026-08-24");
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-08-22" } });
    await userEvent.type(screen.getByLabelText("What for, if you like"), " Flu ");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Time off saved"));
    expect(calls).toContainEqual(["/api/time-off", "POST", { start_date: "2026-08-22", end_date: "2026-08-24", reason: "Flu" }]);
    expect(await screen.findByRole("button", { name: "Edit time off" })).toBeInTheDocument();
  });

  it("takes To along when From is moved past it, and leaves it when From is moved back", async () => {
    mockApi();
    show();
    await heading();
    await userEvent.click(screen.getByRole("button", { name: "Add time off" }));
    const move = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
    move("From", "2026-08-28");
    expect(screen.getByLabelText("To")).toHaveValue("2026-08-28");
    move("From", "2026-08-26");
    expect(screen.getByLabelText("To")).toHaveValue("2026-08-28");
  });

  it("keeps the form open, with what was typed, when it is refused, and says why once", async () => {
    mockApi({ refuse: true });
    show();
    await heading();
    await userEvent.click(screen.getByRole("button", { name: "Add time off" }));
    await userEvent.type(screen.getByLabelText("What for, if you like"), "Flu");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Some of those days are already time off");
    expect(toast.error).not.toHaveBeenCalled();
    expect(screen.getByLabelText("What for, if you like")).toHaveValue("Flu");
  });

  // It went on saying "already time off" beside days that were free.
  it.each(["From", "To"])("takes the refusal away once %s is changed", async (label) => {
    mockApi({ refuse: true });
    show();
    await heading();
    await userEvent.click(screen.getByRole("button", { name: "Add time off" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByRole("alert");
    fireEvent.change(screen.getByLabelText(label), { target: { value: "2026-08-28" } });
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  const ahead: TimeOff = { id: "off9", user_id: "u1", start_date: "2026-09-07", end_date: "2026-09-11", reason: "Spain", created_at: "" };

  it("lists a spell the map can't reach, to edit it", async () => {
    const calls = mockApi({ spells: [holiday, ahead] });
    show();
    await heading();
    await userEvent.click(screen.getByRole("button", { name: "Add time off" }));
    await userEvent.click(await screen.findByRole("button", { name: `Spain ${rangeLabel("2026-09-07", "2026-09-11", "2026-08-25")}` }));
    expect(screen.getByLabelText("From")).toHaveValue("2026-09-07");
    expect(screen.getByLabelText("To")).toHaveValue("2026-09-11");
    expect(screen.getByLabelText("What for, if you like")).toHaveValue("Spain");
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-09-12" } });
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(calls).toContainEqual(["/api/time-off/off9", "PUT", { start_date: "2026-09-07", end_date: "2026-09-12", reason: "Spain" }]));
  });

  it("removes a listed spell", async () => {
    const calls = mockApi({ spells: [ahead] });
    show();
    await heading();
    await userEvent.click(screen.getByRole("button", { name: "Add time off" }));
    await userEvent.click(await screen.findByRole("button", { name: /^Spain/ }));
    await userEvent.click(screen.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(calls).toContainEqual(["/api/time-off/off9", "DELETE", undefined]));
  });

  it("names the spell in the way of a refused save", async () => {
    mockApi({ refuse: true, spells: [ahead] });
    show();
    await heading();
    await userEvent.click(screen.getByRole("button", { name: "Add time off" }));
    await screen.findByRole("button", { name: /^Spain/ });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-09-08" } });
    // Even for the same thing: other days are another spell.
    await userEvent.type(screen.getByLabelText("What for, if you like"), "Spain");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText(`Already off then: Spain, ${rangeLabel("2026-09-07", "2026-09-11", "2026-08-25")}`)).toBeInTheDocument();
  });

  // The answer was lost on the way back, and the spell just saved was called a clash with itself.
  it("takes a spell that turns out to be there as saved", async () => {
    mockApi({ refuse: true, spells: [ahead] });
    show();
    await heading();
    await userEvent.click(screen.getByRole("button", { name: "Add time off" }));
    await screen.findByRole("button", { name: /^Spain/ });
    fireEvent.change(screen.getByLabelText("From"), { target: { value: ahead.start_date } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: ahead.end_date } });
    await userEvent.type(screen.getByLabelText("What for, if you like"), " Spain ");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByLabelText("From")).toBeNull());
    expect(toast.success).toHaveBeenCalledExactlyOnceWith("Time off saved");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("is removed at once, with Undo", async () => {
    const calls = mockApi();
    show("2026-08-10");
    await heading();
    await userEvent.click(screen.getByRole("button", { name: "Edit time off" }));
    await userEvent.click(within(screen.getByRole("region", { name: "Your year" })).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Time off removed", expect.anything()));
    const { action } = vi.mocked(toast).mock.calls[0]![1] as unknown as { action: { onClick: () => void } };
    action.onClick();
    await waitFor(() => expect(calls).toContainEqual(["/api/time-off", "POST", { start_date: "2026-08-08", end_date: "2026-08-16", reason: "Holiday" }]));
  });

  it("Escape closes the form first, then the map", async () => {
    mockApi();
    const onClose = show();
    await heading();
    await userEvent.click(screen.getByRole("button", { name: "Add time off" }));
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByLabelText("From")).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
  });
});
