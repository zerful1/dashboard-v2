import { describe, it, expect, vi, afterEach, onTestFinished } from "vitest";
import { act, render, screen, waitFor, within, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation } from "react-router-dom";
import { DEFAULT_SPLIT } from "@dashboard/shared";
import { Announcer } from "../src/components/ui/Announcer";
import { GymPage } from "../src/features/gym/GymPage";
import { createQueryClient } from "../src/lib/queryClient";
import { keepFocus } from "../src/lib/keepFocus";
import * as apiModule from "../src/lib/api";
import { ApiError } from "../src/lib/api";
import { toast } from "sonner";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }),
}));

// 2026-08-25 is a Tuesday: DEFAULT_SPLIT's Pull (day_type 2).
const TUE = "2026-08-25";
function freeze() {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 7, 25, 12));
}

/** By path, longest prefix first (CLAUDE.md). */
const ROUTES: [string, unknown][] = [
  ["/api/split", DEFAULT_SPLIT],
  ["/api/exercises/muscles", []],
  ["/api/exercises", [{ id: "e1", user_id: "u1", day_type: 2, exercise_name: "Row & Press", sort_order: 1 }]],
  ["/api/workouts/session-detail", { sets: [], cardio: [] }],
  ["/api/workouts/sessions", []],
  ["/api/workouts/session", null],
  ["/api/workouts/last-times", {}],
  ["/api/workouts/day-names", []],
  ["/api/workouts/exercise-names", []],
  ["/api/workouts/set-counts", { first: null, days: [] }],
  ["/api/time-off", []],
  ["/api/profile", { map_body: null }],
];

function mockByPath(first: [string, unknown][] = []) {
  const calls: string[] = [];
  vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
    calls.push(path);
    const hit = [...first, ...ROUTES].find(([p]) => path.startsWith(p));
    if (!hit) throw new Error(`unmocked path: ${path}`);
    return hit[1] as never;
  });
  return calls;
}

/** `gymDay` is what Home's Start/Continue link carries. */
function renderPage(gymDay?: number, search = "") {
  const qc = createQueryClient();
  const def = qc.getDefaultOptions();
  qc.setDefaultOptions({ ...def, queries: { ...def.queries, retry: false } });
  render(
    <MemoryRouter initialEntries={[{ pathname: "/gym", search, state: gymDay === undefined ? null : { gymDay } }]}>
      <QueryClientProvider client={qc}>
        <GymPage />
      </QueryClientProvider>
    </MemoryRouter>,
  );
  return qc;
}

const BEGUN = { id: "s1", user_id: "u1", date: TUE, day_type: 5, day_name: "Upper", notes: null, created_at: "", lifts: 1, sets: 1, volume_kg: 0 };

describe("GymPage's day", () => {
  const heading = () => screen.getByRole("heading", { level: 1 });

  // After a restart it showed the scheduled day with nothing done, beside a Home that said to carry on with this one.
  it("is the one begun today, whatever the schedule says", async () => {
    freeze();
    mockByPath([["/api/workouts/sessions", [BEGUN]]]);
    renderPage();
    expect(await screen.findByRole("button", { name: /^Training day/ })).toBeInTheDocument();
    expect(heading()).toHaveTextContent("Upper");
  });

  it("is not named until the sessions are in, and is the scheduled one when they can't be had", async () => {
    freeze();
    let fail!: (e: Error) => void;
    const spy = vi.spyOn(apiModule, "api").mockImplementation((path: string) => {
      if (path === "/api/workouts/sessions?limit=20") return new Promise((_, reject) => (fail = reject)) as never;
      return Promise.resolve(ROUTES.find(([p]) => path.startsWith(p))?.[1]) as never;
    });
    renderPage();
    await waitFor(() => expect(spy).toHaveBeenCalledWith("/api/split"));
    await act(async () => {});
    expect(screen.queryByRole("button", { name: /^Training day/ })).toBeNull();
    await act(async () => fail(new ApiError(500, "no")));
    expect(await screen.findByRole("button", { name: /^Training day/ })).toBeInTheDocument();
    expect(heading()).toHaveTextContent("Pull");
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("Gym's header", () => {
  it("shows the date as the eyebrow and the day as the title", async () => {
    freeze();
    mockByPath();
    renderPage();
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Pull");
    expect(screen.getByLabelText(/change date/i)).toHaveValue(TUE);
    expect(screen.queryByRole("button", { name: "Back to today" })).toBeNull();
  });

  // On a swapped day Home names the day trained.
  it("opens on the day Home's button sent it to", async () => {
    freeze();
    mockByPath();
    renderPage(1);
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Legs"));
    expect(screen.getByLabelText(/change date/i)).toHaveValue(TUE);
  });

  // The history entry kept it, so a reload two days later opened Gym on that day again.
  it("takes the day Home sent once: a reload opens on the split's own", async () => {
    freeze();
    mockByPath();
    let state: unknown = "unread";
    const Entry = () => ((state = useLocation().state), null);
    render(
      <MemoryRouter initialEntries={[{ pathname: "/gym", state: { gymDay: 1 } }]}>
        <QueryClientProvider client={createQueryClient()}>
          <GymPage />
          <Entry />
        </QueryClientProvider>
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Legs"));
    expect(state).toBeNull();
  });

  it("offers Back to today only on another date, and it returns to today", async () => {
    freeze();
    mockByPath();
    renderPage();
    fireEvent.change(await screen.findByLabelText(/change date/i), { target: { value: "2026-05-20" } });
    await userEvent.click(await screen.findByRole("button", { name: "Back to today" }));
    expect(screen.getByLabelText(/change date/i)).toHaveValue(TUE);
    expect(screen.queryByRole("button", { name: "Back to today" })).toBeNull();
  });

  it("switches day from the sheet behind the title", async () => {
    freeze();
    mockByPath();
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: /^Training day/ }));
    const sheet = screen.getByRole("dialog", { name: "Training day" });
    expect(within(sheet).getByRole("button", { name: "Pull" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(within(sheet).getByRole("button", { name: "Legs" }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Legs");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Training day" })).toBeNull());
  });

  // Only Log has the date and the day. Above the tabs they moved them, and a double tap on Stats landed in its search box.
  it("stands under the tabs on a phone, so they stay where they are from tab to tab", async () => {
    freeze();
    mockByPath();
    renderPage();
    const day = await screen.findByRole("heading", { level: 1, name: /Pull/ });
    expect(screen.getByRole("tablist").compareDocumentPosition(day)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(screen.getByRole("tabpanel", { name: "Log" })).toContainElement(day);
  });

  it("starts an empty day with adding its exercises", async () => {
    freeze();
    mockByPath([["/api/exercises?", []]]);
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Add exercises" }));
    expect(screen.getByRole("textbox", { name: "New exercise name" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Done editing" }));
    expect(screen.getByRole("button", { name: "Add exercises" })).toBeInTheDocument();
    // The same thing under two names.
    expect(screen.queryByRole("button", { name: "Edit exercises" })).toBeNull();
  });

  it("doesn't say a day has no exercises before its list is in, or when it couldn't be loaded", async () => {
    freeze();
    let answer: { list?: unknown; fail?: (e: Error) => void } = {};
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
      if (path === "/api/exercises?day_type=2" || path.startsWith("/api/exercises?")) {
        if (answer.list) return answer.list as never;
        return new Promise((_, no) => (answer.fail = no)) as never;
      }
      const hit = ROUTES.find(([p]) => path.startsWith(p));
      if (!hit) throw new Error(`unmocked path: ${path}`);
      return hit[1] as never;
    });
    renderPage();
    expect(await screen.findByRole("status", { name: "Loading the day" })).toBeInTheDocument();
    expect(screen.queryByText(/No exercises on this day/)).toBeNull();

    await act(async () => answer.fail!(new ApiError(500, "boom")));
    expect(await screen.findByText("Couldn't load this day's exercises")).toBeInTheDocument();
    expect(screen.queryByText(/No exercises on this day/)).toBeNull();

    answer = { list: [] };
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("No exercises on this day yet")).toBeInTheDocument();
  });

  // Deferred from #32: Add before today's sets loaded overwrote set 1.
  it("won't log a set while today's sets are still loading", async () => {
    freeze();
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
      if (path.startsWith("/api/workouts/session?")) return new Promise(() => {}) as never;
      const hit = ROUTES.find(([p]) => path.startsWith(p));
      if (!hit) throw new Error(`unmocked path: ${path}`);
      return hit[1] as never;
    });
    renderPage();
    await userEvent.click(await screen.findByText("Row & Press"));
    const sheet = within(await screen.findByRole("dialog", { name: "Row & Press" }));
    await userEvent.type(sheet.getByLabelText(/weight/i), "90");
    await userEvent.type(sheet.getByLabelText(/reps/i), "6");
    expect(sheet.getByRole("button", { name: "Add set" })).toBeDisabled();
  });

  // Add set clears the reps, and a failure used to leave them cleared with only the toast saying the set was not saved.
  it("gives a failed Add set its reps back", async () => {
    freeze();
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string, init?: RequestInit) => {
      if (init?.method === "POST" && path.startsWith("/api/workouts/sets")) throw new ApiError(500, "boom");
      const hit = ROUTES.find(([p]) => path.startsWith(p));
      if (!hit) throw new Error(`unmocked path: ${path}`);
      return hit[1] as never;
    });
    renderPage();
    await userEvent.click(await screen.findByText("Row & Press"));
    const sheet = within(await screen.findByRole("dialog", { name: "Row & Press" }));
    await userEvent.type(sheet.getByLabelText(/weight/i), "90");
    await userEvent.type(sheet.getByLabelText(/reps/i), "6");
    await userEvent.click(sheet.getByRole("button", { name: /add set 1/i }));
    await waitFor(() => expect(sheet.getByLabelText(/reps/i)).toHaveValue("6"));
    expect(sheet.getByLabelText(/weight/i)).toHaveValue("90");
  });

  // A failed load left the sheet sure there were no sets, so Add set 1 returned and sent.
  it("won't log a set when today's sets failed to load, and says why", async () => {
    freeze();
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
      if (path.startsWith("/api/workouts/session?")) throw new ApiError(500, "boom");
      const hit = ROUTES.find(([p]) => path.startsWith(p));
      if (!hit) throw new Error(`unmocked path: ${path}`);
      return hit[1] as never;
    });
    renderPage();
    await userEvent.click(await screen.findByText("Row & Press"));
    const sheet = within(await screen.findByRole("dialog", { name: "Row & Press" }));
    expect(await sheet.findByText("Couldn't load your sets")).toBeInTheDocument();
    await userEvent.type(sheet.getByLabelText(/weight/i), "90");
    await userEvent.type(sheet.getByLabelText(/reps/i), "6");
    expect(sheet.getByRole("button", { name: "Add set" })).toBeDisabled();
  });

  // Logging on a past date compares against the days before IT.
  it("asks for last time before the date being logged", async () => {
    freeze();
    const calls = mockByPath();
    renderPage();
    await screen.findByText("Row & Press");
    expect(calls).toContain(`/api/workouts/last-times?before=${TUE}&name=Row%20%26%20Press`);
    fireEvent.change(screen.getByLabelText(/change date/i), { target: { value: "2026-05-20" } });
    await waitFor(() => expect(calls).toContain("/api/workouts/last-times?before=2026-05-20&name=Row%20%26%20Press"));
  });

  it("heads the sets with that date, and with Today only today", async () => {
    freeze();
    const set = { id: "s1", user_id: "u1", session_id: "sess", exercise_name: "Row & Press", set_number: 1, weight_kg: 80, reps: 8, reps_left: null, reps_right: null, is_bodyweight: false };
    mockByPath([["/api/workouts/session?", { id: "sess", user_id: "u1", date: TUE, day_type: 2, day_name: "Pull", notes: null, created_at: "", sets: [set], cardio: [] }]]);
    renderPage();
    const heading = async () => within(await screen.findByRole("dialog")).getAllByRole("columnheader").at(-1);
    await userEvent.click(await screen.findByRole("button", { name: /^Row & Press/ }));
    expect(await heading()).toHaveTextContent("Today");
    fireEvent.change(screen.getByLabelText(/change date/i), { target: { value: "2026-05-20" } });
    await waitFor(async () => expect(await heading()).toHaveTextContent("Wed 20 May"));
  });
});

// useSplit falls back to DEFAULT_SPLIT, so a split that failed with nothing cached named the default's day.
describe("Gym, opened from Settings", () => {
  it("opens the split editor from ?open=split, after the split loads", async () => {
    mockByPath();
    renderPage(undefined, "?open=split");
    expect(await screen.findByRole("dialog", { name: /split/i })).toBeInTheDocument();
  });
});

/** One part of the day down, the rest of ROUTES as they are. */
function mockDown(part: string, up: unknown) {
  const state = { down: true };
  vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
    if (path.startsWith(part)) {
      if (state.down) throw new ApiError(500, "boom");
      return up as never;
    }
    const hit = ROUTES.find(([p]) => path.startsWith(p));
    if (!hit) throw new Error(`unmocked path: ${path}`);
    return hit[1] as never;
  });
  return state;
}

describe("Gym, while last time is on its way", () => {
  /** Last time's answer comes when `answer` is called. It is asked for once the day's lifts are in, and "Loading the day" shows before that. */
  function slow() {
    let answer: (() => void) | undefined;
    vi.spyOn(apiModule, "api").mockImplementation((path: string) => {
      const hit = ROUTES.find(([p]) => path.startsWith(p));
      if (!hit) throw new Error(`unmocked path: ${path}`);
      return path.startsWith("/api/workouts/last-times") ? new Promise((r) => (answer = () => r(hit[1] as never))) : Promise.resolve(hit[1] as never);
    });
    return { asked: () => waitFor(() => expect(answer).toBeDefined()), answer: () => act(async () => answer!()) };
  }

  // A stop moves east by its weight and a long name then wraps, so the list jumped as the figures came.
  it("holds the list back for its figures", async () => {
    freeze();
    const last = slow();
    renderPage();
    await last.asked();
    expect(screen.getByText("Loading the day")).toBeInTheDocument();
    expect(screen.queryByText("Row & Press")).toBeNull();
    await last.answer();
    expect(await screen.findByText("No history")).toBeInTheDocument();
    expect(screen.getByText("Row & Press")).toBeInTheDocument();
  });

  it("but not for long", async () => {
    freeze();
    const last = slow();
    renderPage();
    await last.asked();
    expect(screen.getByText("Loading the day")).toBeInTheDocument();
    expect(await screen.findByText("Row & Press", {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.queryByText("No history")).toBeNull();
  });
});

describe("Gym, when part of the day fails to load", () => {
  // Every lift said "No history", and its sheet that this was the first time.
  it("says last time didn't load, rather than that there wasn't one", async () => {
    freeze();
    vi.mocked(toast.error).mockClear();
    const set = { id: "s1", session_id: "x", exercise_name: "Row & Press", set_number: 1, weight_kg: 60, reps: 8, reps_left: null, reps_right: null, is_bodyweight: false, created_at: "" };
    const state = mockDown("/api/workouts/last-times", { "Row & Press": { date: "2026-08-18", sets: [set] } });
    renderPage();
    expect(await screen.findByText("Couldn't load last time")).toBeInTheDocument();
    expect(screen.getByText("Row & Press")).toBeInTheDocument();
    expect(screen.queryByText("No history")).toBeNull();
    expect(toast.error).not.toHaveBeenCalled();
    state.down = false;
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(screen.queryByText("Couldn't load last time")).toBeNull());
    expect(screen.queryByText("No history")).toBeNull();
  });

  // The sets and the run logged an hour ago were missing, as if they had been deleted.
  it("says that what was logged didn't load, rather than leaving it out", async () => {
    freeze();
    const run = { id: "c1", session_id: "s9", exercise: "Treadmill", distance_miles: 2, duration_minutes: 15, speed: null, incline: null, calories_burned: null, created_at: "" };
    const state = mockDown("/api/workouts/session?", {
      id: "s9", user_id: "u1", date: TUE, day_type: 2, day_name: "Pull", notes: null, created_at: "", sets: [], cardio: [run],
    });
    renderPage();
    expect(await screen.findByText("Couldn't load what you logged")).toBeInTheDocument();
    state.down = false;
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText(/Treadmill/)).toBeInTheDocument();
    expect(screen.queryByText("Couldn't load what you logged")).toBeNull();
  });

  // Three lifts logged out of six read "3 / 3", a finished day.
  it("counts nothing when the day's exercises didn't load, and says so over what was logged", async () => {
    freeze();
    const set = { id: "x1", user_id: "u1", session_id: "s9", exercise_name: "Curl", set_number: 1, weight_kg: 30, reps: 8, reps_left: null, reps_right: null, is_bodyweight: false };
    const day = { id: "s9", user_id: "u1", date: TUE, day_type: 2, day_name: "Pull", notes: null, created_at: "", sets: [set], cardio: [] };
    const state = { down: true };
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
      if (path.startsWith("/api/exercises?") && state.down) throw new ApiError(500, "boom");
      return (path.startsWith("/api/workouts/session?") ? day : ROUTES.find(([p]) => path.startsWith(p))![1]) as never;
    });
    renderPage();
    expect(await screen.findByText("Couldn't load the rest of this day")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Curl/ })).toBeInTheDocument();
    expect(screen.queryByText(/exercises done/)).toBeNull();
    state.down = false;
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("1 of 2 exercises done")).toBeInTheDocument();
    expect(screen.queryByText("Couldn't load the rest of this day")).toBeNull();
  });

  it("says one thing when both what was logged and last time failed, and asks for both again", async () => {
    freeze();
    const state = { down: true };
    const asked: string[] = [];
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
      if (/session\?|last-times/.test(path)) {
        asked.push(path);
        if (state.down) throw new ApiError(500, "boom");
      }
      return ROUTES.find(([p]) => path.startsWith(p))![1] as never;
    });
    renderPage();
    await screen.findByText("Couldn't load what you logged");
    expect(screen.getAllByRole("button", { name: "Retry" })).toHaveLength(1);
    expect(screen.queryByText("Couldn't load last time")).toBeNull();
    state.down = false;
    asked.length = 0;
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(screen.queryByText("Couldn't load what you logged")).toBeNull());
    expect(asked).toHaveLength(2);
  });
});

describe("Gym, when the split fails to load", () => {
  /** ROUTES, with the split and the last logged day answered by the test. */
  function mockSplit(split: () => unknown, sessions: unknown[] = []) {
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
      if (path.startsWith("/api/split")) return split() as never;
      if (path.startsWith("/api/workouts/sessions")) return sessions as never;
      const hit = ROUTES.find(([p]) => path.startsWith(p));
      if (!hit) throw new Error(`unmocked path: ${path}`);
      return hit[1] as never;
    });
  }

  it("says so, and names no day", async () => {
    freeze();
    vi.mocked(toast.error).mockClear();
    mockSplit(() => { throw new ApiError(500, "boom"); });
    renderPage();
    expect(await screen.findByText("Couldn't load your split")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    // One failure, one message: the page's line, not a toast as well.
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("offers Retry, which loads the split and names the day", async () => {
    freeze();
    let down = true;
    mockSplit(() => { if (down) throw new ApiError(500, "boom"); return DEFAULT_SPLIT; });
    renderPage();
    expect(await screen.findByText("Couldn't load your split")).toBeInTheDocument();
    down = false;
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Pull");
  });

  // The focus stays in the box Retry was in. With the tabs in that box as well, the next stop was Log, five tabs back.
  it("goes on from below the tabs when a tab's Retry fails again", async () => {
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
      if (path.startsWith("/api/workouts/set-counts")) {
        await new Promise((r) => setTimeout(r, 20));
        throw new ApiError(500, "boom");
      }
      return ROUTES.find(([p]) => path.startsWith(p))![1] as never;
    });
    // As the app does, for every page.
    onTestFinished(keepFocus());
    renderPage();
    await userEvent.click(await screen.findByRole("tab", { name: "Muscles" }));
    const first = await screen.findByRole("button", { name: "Retry" });
    first.focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(first).not.toBeInTheDocument());
    const second = await screen.findByRole("button", { name: "Retry" });
    await userEvent.tab();
    expect(second).toHaveFocus();
  });

  // Thursday is DEFAULT_SPLIT's rest day, where falling back to the last logged day latches.
  it("decides the day from the real split when it arrives after a failure", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 7, 27, 12)); // Thu
    const thursdayIsPush = { ...DEFAULT_SPLIT, week: [3, 2, 1, 3, 5, 4, "rest"] };
    let down = true;
    mockSplit(
      () => { if (down) throw new ApiError(500, "boom"); return thursdayIsPush; },
      [{ id: "s0", user_id: "u1", date: "2026-08-24", day_type: 5, day_name: "Upper", notes: null, created_at: "", lifts: 1, sets: 1 }],
    );
    const qc = renderPage();
    await screen.findByText("Couldn't load your split");
    down = false;
    await act(() => qc.refetchQueries({ queryKey: ["split"] }));
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Push");
  });
});

describe("Gym's sub-tabs", () => {
  // The Plates tab is the plate calculator; it replaces the Log and the day above it.
  it("opens the plate calculator on Plates, in place of the Log", async () => {
    freeze();
    mockByPath();
    renderPage();
    expect(await screen.findByText("Row & Press")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: "Plates" }));
    expect(await screen.findByText("Machine starts at")).toBeInTheDocument();
    expect(screen.queryByText("Row & Press")).toBeNull();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Gym");
  });

  it("opens the muscle map on Muscles", async () => {
    freeze();
    mockByPath();
    renderPage();
    await userEvent.click(await screen.findByRole("tab", { name: "Muscles" }));
    expect(await screen.findByText("Log some sets and the muscles they work will show here.")).toBeInTheDocument();
    expect(screen.queryByText("Row & Press")).toBeNull();
  });
});

describe("Gym's count and the next stop", () => {
  const two = [
    { id: "e1", user_id: "u1", day_type: 2, exercise_name: "Row & Press", sort_order: 1 },
    { id: "e2", user_id: "u1", day_type: 2, exercise_name: "Curl", sort_order: 2 },
  ];
  const session = { id: "ws1", user_id: "u1", date: TUE, day_type: 2, day_name: "Pull", notes: null, created_at: "" };
  const logged = {
    id: "s1", user_id: "u1", session_id: "ws1", exercise_name: "Row & Press", set_number: 1, weight_kg: 90, reps: 6,
    reps_left: null, reps_right: null, is_bodyweight: false,
  };
  function mockDay(exercises: unknown = two) {
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
      if (path.startsWith("/api/exercises")) return (typeof exercises === "function" ? exercises() : exercises) as never;
      if (path.startsWith("/api/workouts/session?")) return { ...session, sets: [logged], cardio: [] } as never;
      if (path.startsWith("/api/workouts/coaching")) return null as never;
      const hit = ROUTES.find(([p]) => path.startsWith(p));
      if (!hit) throw new Error(`unmocked path: ${path}`);
      return hit[1] as never;
    });
  }
  function desktop() {
    vi.stubGlobal("matchMedia", (q: string) => ({
      matches: q.includes("min-width"), media: q, addEventListener: () => {}, removeEventListener: () => {},
    }));
  }
  afterEach(() => vi.unstubAllGlobals());

  it("counts the exercises done, and marks the first one not done", async () => {
    freeze();
    mockDay();
    renderPage();
    expect(await screen.findByText("1 of 2 exercises done")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /^Curl/ })).toHaveAttribute("aria-current", "step");
    expect(screen.getByRole("button", { name: /^Row & Press, done, 1 set, top 90 × 6/ })).not.toHaveAttribute("aria-current");
  });

  it("claims no count and no next stop when today's sets failed", async () => {
    freeze();
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
      if (path.startsWith("/api/workouts/session?")) throw new ApiError(500, "boom");
      const hit = ROUTES.find(([p]) => path.startsWith(p));
      if (!hit) throw new Error(`unmocked path: ${path}`);
      return hit[1] as never;
    });
    renderPage();
    await userEvent.click(await screen.findByText("Row & Press"));
    await screen.findByText("Couldn't load your sets");
    expect(screen.queryByText(/exercises done/)).toBeNull();
    expect(document.querySelector('[aria-current="step"]')).toBeNull();
  });

  it("opens a desktop's panel on the next one to do, and a refetch keeps what was typed", async () => {
    freeze();
    desktop();
    let n = 0;
    // A new order number each time, so the refetch hands back a new object.
    mockDay(() => two.map((e) => ({ ...e, sort_order: e.sort_order + n++ })));
    const qc = renderPage();
    const panel = within(await screen.findByRole("region", { name: "Curl" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.type(panel.getByLabelText("Reps"), "11");
    await act(() => qc.refetchQueries({ queryKey: ["exercises"] }));
    expect(n).toBeGreaterThan(2);
    expect(panel.getByLabelText("Reps")).toHaveValue("11");
  });

  it("goes to the next exercise and back from inside the sheet, and stops at each end", async () => {
    freeze();
    mockDay();
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: /^Row & Press/ }));
    expect(await screen.findByRole("dialog", { name: "Row & Press" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "No previous exercise" })).toHaveAttribute("aria-disabled", "true");
    render(<Announcer />);
    await userEvent.click(screen.getByRole("button", { name: "Next exercise: Curl" }));
    expect(await screen.findByRole("dialog", { name: "Curl" })).toBeInTheDocument();
    // The button that was pressed has the focus still, and names the exercise after.
    await waitFor(() => expect(document.getElementById("announcer")).toHaveTextContent("Curl"));
    // At the end the button stays and does nothing.
    await userEvent.click(screen.getByRole("button", { name: "No next exercise" }));
    expect(screen.getByRole("dialog", { name: "Curl" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Previous exercise: Row & Press" }));
    expect(await screen.findByRole("dialog", { name: "Row & Press" })).toBeInTheDocument();
  });

  it("keeps a half-typed set on a desktop while another tab is open", async () => {
    freeze();
    desktop();
    mockDay();
    renderPage();
    await userEvent.type(await screen.findByLabelText("Reps"), "7");
    await userEvent.click(screen.getByRole("tab", { name: "History" }));
    expect(screen.queryByRole("region", { name: "Curl" })).toBeNull();
    await userEvent.click(screen.getByRole("tab", { name: "Log" }));
    expect(screen.getByLabelText("Reps")).toHaveValue("7");
  });

  it("edits exercises from the word under the road, and Done leaves", async () => {
    freeze();
    mockDay();
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Edit exercises" }));
    expect(screen.getByRole("button", { name: "Drag Curl" })).toBeInTheDocument();
    // The button is gone and stood under all this, so the next Tab would have left the page.
    expect(screen.getByRole("heading", { level: 2 })).toHaveFocus();
    await userEvent.click(screen.getByRole("button", { name: "Done editing" }));
    expect(screen.queryByRole("button", { name: "Drag Curl" })).toBeNull();
    expect(screen.getByRole("button", { name: "Edit exercises" })).toHaveFocus();
  });
});

// History's "Edit in Log" on a day the split has since reused, or whose exercises have gone.
describe("a date that already has a session", () => {
  const SESSION = { id: "s9", user_id: "u1", date: TUE, day_type: 2, day_name: "Upper A", notes: null, created_at: "" };
  const set = (id: string, name: string, n: number) => ({
    id, user_id: "u1", session_id: "s9", exercise_name: name, set_number: n, weight_kg: 60, reps: 8,
    reps_left: null, reps_right: null, is_bodyweight: false,
  });

  function mock(initial: unknown[]) {
    let sets = initial;
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string, init?: RequestInit) => {
      if (init?.method === "DELETE") return void (sets = []) as never;
      if (path.startsWith("/api/workouts/session?")) return { ...SESSION, sets, cardio: [] } as never;
      const hit = ROUTES.find(([p]) => path.startsWith(p));
      if (!hit) throw new Error(`unmocked path: ${path}`);
      return hit[1] as never;
    });
  }

  it("is headed with the session's own name and lists what was logged beyond today's list", async () => {
    freeze();
    mock([set("x1", "Bench Press", 1)]);
    renderPage();
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Upper A"));
    const rows = await screen.findAllByRole("button", { name: /Row & Press|Bench Press/ });
    expect(rows.map((r) => r.textContent)).toEqual([expect.stringContaining("Row & Press"), expect.stringContaining("Bench Press")]);
    expect(screen.getByText("1 of 2 exercises done")).toBeInTheDocument();

    await userEvent.click(rows[1]!);
    const sheet = within(await screen.findByRole("dialog", { name: "Bench Press" }));
    // The only set goes, and the sheet stays so it can be logged again.
    await userEvent.click(sheet.getByRole("button", { name: "Delete set 1" }));
    expect(screen.getByRole("dialog", { name: "Bench Press" })).toBeInTheDocument();
    expect(sheet.getByRole("button", { name: /add set 1/i })).toBeInTheDocument();
  });

  it("adds no rows when everything logged is on the list", async () => {
    freeze();
    mock([set("x1", "Row & Press", 1)]);
    renderPage();
    await screen.findByText("1 of 1 exercises done");
    expect(await screen.findAllByRole("button", { name: /Row & Press/ })).toHaveLength(1);
  });
});

describe("Gym, adding an exercise", () => {
  it("gives the name back when the save fails", async () => {
    freeze();
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string, init?: RequestInit) => {
      if (init?.method === "POST" && path === "/api/exercises") throw new ApiError(0, "Offline", "network");
      return ROUTES.find(([p]) => path.startsWith(p))![1] as never;
    });
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Edit exercises" }));
    const box = screen.getByLabelText("New exercise name");
    await userEvent.type(box, "Cable Curl{Enter}");
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(box).toHaveValue("Cable Curl");
  });
});
