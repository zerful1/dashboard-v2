import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { onlineManager, QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import type { ExerciseMuscles, Muscle, SetCount, SetCounts } from "@dashboard/shared";
import { toast } from "sonner";
import { MusclesTab } from "../src/features/gym/muscles/MusclesTab";
import { WeekStacks } from "../src/features/gym/muscles/WeekStacks";
import { BODIES, standing, TALL } from "../src/features/gym/muscles/body";
import { createQueryClient } from "../src/lib/queryClient";
import * as apiModule from "../src/lib/api";
import { ApiError } from "../src/lib/api";
import { shortDate } from "../src/lib/dates";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/auth/AuthProvider", () => ({ useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }) }));

const day = (date: string, exercise_name: string, sets: number): SetCount => ({ date, exercise_name, sets });
/** As this machine writes it: "20 Oct", or CI's "Oct 20". */
const on = (iso: string) => shortDate(iso, "2026-12-24");
/** Today is Thursday 24 December. Bench and rows this week and the four before; shrugs in October only. */
const COUNTS: SetCounts = {
  first: "2026-06-01",
  days: [
    day("2026-10-20", "Barbell Shrugs", 3),
    ...["2026-11-23", "2026-11-30", "2026-12-07", "2026-12-14"].flatMap((d) => [day(d, "Bench Press", 4), day(d, "Lat Pulldown", 2)]),
    day("2026-12-21", "Bench Press", 5),
    day("2026-12-22", "Pec Deck", 3),
    day("2026-12-22", "Lat Pulldown", 3),
  ],
};

type Answer = unknown | (() => unknown);
/** By path, a test's own first. A function answers per call. */
function mockApi(over: Record<string, Answer> = {}) {
  const routes = {
    ...over,
    "/api/workouts/set-counts": COUNTS,
    "/api/exercises/muscles": [] as ExerciseMuscles[],
    "/api/workouts/stats": [],
    "/api/time-off": [],
    "/api/profile": { map_body: null },
    ...over,
  } as Record<string, Answer>;
  vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
    const hit = Object.entries(routes).find(([p]) => path.startsWith(p));
    if (!hit) throw new Error(`unmocked path: ${path}`);
    return (typeof hit[1] === "function" ? await (hit[1] as () => unknown)() : hit[1]) as never;
  });
}

function show(seed?: (qc: QueryClient) => void) {
  const qc = createQueryClient();
  const def = qc.getDefaultOptions();
  qc.setDefaultOptions({ ...def, queries: { ...def.queries, retry: false } });
  seed?.(qc);
  return render(
    <MemoryRouter>
      <QueryClientProvider client={qc}>
        <MusclesTab />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

const panel = async (name: string) => within(await screen.findByRole("region", { name }));
const rows = (of: Awaited<ReturnType<typeof panel>>) => of.queryAllByRole("button").map((b) => b.textContent);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 24, 12));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("Muscles, the last 7 days", () => {
  it("opens on the most worked muscle, with its usual week and the lifts behind it", async () => {
    mockApi();
    show();
    const chest = await panel("Chest");
    expect(chest.getByText("8", { selector: "p" })).toBeInTheDocument();
    expect(chest.getByText("sets, usually 4 a week")).toBeInTheDocument();
    expect(rows(chest)).toEqual(["Bench Press5", "Pec Deck3"]);
    expect(screen.getByRole("button", { name: "Chest, 8 sets" })).toHaveAttribute("aria-pressed", "true");
  });

  it("points a number at every muscle that had a set, and at no other", async () => {
    mockApi();
    show();
    await panel("Chest");
    // Bench 5 and Pec Deck 3; pulldown 3: whole for what each is for, half for what helps.
    const numbers = screen.getAllByRole("button").filter((b) => b.hasAttribute("data-glide")).map((b) => b.getAttribute("aria-label"));
    expect(numbers.sort()).toEqual(["Biceps, 1½ sets", "Chest, 8 sets", "Front shoulder, 4 sets", "Lats, 3 sets", "Triceps, 2½ sets", "Upper back, 1½ sets"]);
  });

  it("shows the muscle whose number is pressed, and which sets count half", async () => {
    mockApi();
    show();
    await panel("Chest");
    await userEvent.click(screen.getByRole("button", { name: "Triceps, 2½ sets" }));
    const triceps = await panel("Triceps");
    expect(rows(triceps)).toEqual(["Bench Presshalf of 52½"]);
    expect(screen.queryByRole("region", { name: "Chest" })).toBeNull();
    expect(screen.getByRole("button", { name: "Chest, 8 sets" })).toHaveAttribute("aria-pressed", "false");
  });

  // Only the number pressed says that it is pressed; what changed is further down the page.
  it("says a pressed muscle's figure to a screen reader, and each lift's in words", async () => {
    mockApi();
    show();
    const chest = await panel("Chest");
    expect(screen.getByRole("status")).toHaveTextContent(/^$/);
    expect(chest.getByRole("button", { name: "Bench Press, 5 sets" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "traps" }));
    expect(screen.getByRole("status")).toHaveTextContent(/^Traps, 0 sets$/);
    await userEvent.click(screen.getByRole("button", { name: "Triceps, 2½ sets" }));
    expect(screen.getByRole("status")).toHaveTextContent(/^Triceps, 2½ sets$/);
    expect((await panel("Triceps")).getByRole("button", { name: "Bench Press, 2½ sets, half of 5" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "4-week average" }));
    expect(screen.getByRole("status")).toHaveTextContent(/^Triceps, 2 sets a week$/);
  });

  it("shows the muscle tapped on the body", async () => {
    mockApi();
    const { container } = show();
    await panel("Chest");
    const svg = container.querySelector("svg")!;
    const [w, h] = [Number(svg.getAttribute("width")), Number(svg.getAttribute("height"))];
    const [x, y] = BODIES.male.back.at.lats!;
    fireEvent.click(svg, { clientX: standing("male", w, h, 4).back + (x * h) / TALL, clientY: (y * h) / TALL });
    expect(await panel("Lats")).toBeTruthy();
  });

  it("names the muscles with nothing, and says when each lift that works one was last done", async () => {
    mockApi();
    show();
    await panel("Chest");
    await userEvent.click(screen.getByRole("button", { name: "traps" }));
    const traps = await panel("Traps");
    expect(traps.getByText("0")).toBeInTheDocument();
    expect(traps.getByText("sets, usually none")).toBeInTheDocument();
    expect(rows(traps)).toEqual([`Barbell ShrugsLast ${on("2026-10-20")}`]);
    await userEvent.click(screen.getByRole("button", { name: "7 more" }));
    await userEvent.click(screen.getByRole("button", { name: "calves" }));
    const calves = await panel("Calves");
    expect(calves.getByText("No lift from the last 12 weeks works this.")).toBeInTheDocument();
    expect(rows(calves)).toEqual([]);
  });

  it("folds a long list of names, and unfolds it where it was", async () => {
    mockApi();
    show();
    await panel("Chest");
    const said = screen.getByText(/^Nothing for/);
    expect(said).toHaveTextContent("Nothing for side shoulder, rear shoulder, forearms, traps, lower back, abs or 7 more");
    await userEvent.click(within(said).getByRole("button", { name: "7 more" }));
    expect(said).toHaveTextContent(/abs, obliques, .* or calves$/);
    // The word pressed is gone, and with it the focus.
    expect(within(said).getByRole("button", { name: "obliques" })).toHaveFocus();
  });

  it("names them all when they are few", async () => {
    // Every muscle but eight.
    mockApi({ "/api/exercises/muscles": [{ exercise_name: "Bench Press", main: ["chest", "front-delts", "side-delts", "rear-delts", "biceps", "triceps", "forearms", "traps"], also: ["upper-back", "lats", "lower-back"] }] });
    show();
    await panel("Chest");
    expect(screen.getByText(/^Nothing for/)).toHaveTextContent("Nothing for abs, obliques, glutes, quads, hamstrings, inner thigh, outer hip or calves");
  });

  // On its own, a comma went to the start of the next line.
  it("keeps each word in one piece with its comma", async () => {
    mockApi();
    show();
    await panel("Chest");
    // By its name, which leaves the comma out.
    const piece = (name: string) => screen.getByRole("button", { name }).textContent;
    expect(["side shoulder", "forearms", "abs", "7 more"].map(piece)).toEqual(["side shoulder,", "forearms,", "abs", "7 more"]);
  });

  // Below a short screen's map, or up above the names at the foot, the change would go unseen.
  it("brings a pressed muscle's figures into view, and moves nothing on opening", async () => {
    const seen: string[] = [];
    Element.prototype.scrollIntoView = function (this: Element, how) {
      // With what stands right under the figures, or the menu covers all that says why: three lifts, or one where the map leaves no more.
      expect(this).toHaveClass("scroll-mb-[58px]", "max-lg:[@media(min-height:740px)]:scroll-mb-[150px]", "lg:scroll-mb-4");
      seen.push(`${this.textContent} ${(how as ScrollIntoViewOptions).block}`);
    };
    try {
      mockApi();
      show();
      await panel("Chest");
      expect(seen).toEqual([]);
      await userEvent.click(screen.getByRole("button", { name: "Triceps, 2½ sets" }));
      expect(seen).toEqual(["2½Tricepssets, usually 2 a week nearest"]);
      // One with no lift at all has a line there that says so.
      await userEvent.click(screen.getByRole("button", { name: "abs" }));
      expect(seen[1]).toBe("0Abssets, usually none nearest");
    } finally {
      delete (Element.prototype as Partial<Element>).scrollIntoView;
    }
  });

  // They share 15 px on a phone: the wrong one is chosen now and then, and the next tap puts it right.
  it("goes between the heads of a shoulder when one is tapped again, and leaves any other muscle chosen", async () => {
    mockApi();
    const { container } = show();
    await panel("Chest");
    const svg = container.querySelector("svg")!;
    const [w, h] = [Number(svg.getAttribute("width")), Number(svg.getAttribute("height"))];
    const tap = (side: "front" | "back", muscle: Muscle) => {
      const [x, y] = BODIES.male[side].at[muscle]!;
      fireEvent.click(svg, { clientX: standing("male", w, h, 4)[side] + (x * h) / TALL, clientY: (y * h) / TALL });
    };
    tap("front", "side-delts");
    await panel("Side shoulder");
    tap("front", "side-delts");
    await panel("Front shoulder");
    // Chosen by its number, so the tap on its spot is not a second try.
    await userEvent.click(screen.getByRole("button", { name: "Chest, 8 sets" }));
    await userEvent.click(screen.getByRole("button", { name: "Front shoulder, 4 sets" }));
    tap("back", "lats");
    tap("front", "front-delts");
    await panel("Front shoulder");
    // Each of these has another muscle within a thumb's miss.
    for (const [side, muscle, name] of [["back", "lats", "Lats"], ["front", "biceps", "Biceps"], ["front", "quads", "Quads"]] as const) {
      tap(side, muscle);
      await panel(name);
      tap(side, muscle);
      await panel(name);
    }
  });

  // Correcting one makes another muscle the most worked, and the figures behind the sheet would change to its.
  it("keeps to the muscle whose lift was opened, and moves nothing for it", async () => {
    const seen: string[] = [];
    Element.prototype.scrollIntoView = function () { seen.push("moved"); };
    try {
      let mine: ExerciseMuscles[] = [];
      mockApi({
        "/api/exercises/muscles": () => mine,
        "/api/workouts/stats?exercise_name=Bench": [
          { session_id: "s1", date: "2026-12-21", day_name: "Push", exercise_name: "Bench Press", set_number: 1, weight_kg: 80, reps: 8, reps_left: null, reps_right: null, is_bodyweight: false },
        ],
      });
      let client!: QueryClient;
      show((qc) => (client = qc));
      await userEvent.click((await panel("Chest")).getByRole("button", { name: "Bench Press, 5 sets" }));
      await screen.findByRole("dialog", { name: "Bench Press" });
      mine = [{ exercise_name: "Bench Press", main: ["abs"], also: [] }];
      await act(() => client.invalidateQueries({ queryKey: ["exerciseMuscles"] }));
      await vi.waitFor(() => expect(screen.getByRole("region", { name: "Chest", hidden: true })).toHaveTextContent(/^3Chest/));
      expect(seen).toEqual([]);
    } finally {
      delete (Element.prototype as Partial<Element>).scrollIntoView;
    }
  });

  it("draws the 12 weeks behind the figure, this one lit", async () => {
    mockApi();
    show();
    const weeks = (await panel("Chest")).getByRole("img", { name: /^Sets in each week/ });
    expect(weeks).toHaveAccessibleName("Sets in each week, the latest last: 0, 0, 0, 0, 0, 0, 0, 4, 4, 4, 4, 8");
    const lit = () => [...weeks.querySelectorAll("path.stroke-text")].length;
    expect(lit()).toBe(1);
    await userEvent.click(screen.getByRole("button", { name: "4-week average" }));
    expect(lit()).toBe(4);
  });
});

describe("Muscles, 4 weeks", () => {
  it("is the average a week, beside everything it is the average of", async () => {
    mockApi();
    show();
    await panel("Chest");
    await userEvent.click(screen.getByRole("button", { name: "4-week average" }));
    const chest = await panel("Chest");
    // 27 November to 24 December: 4 + 4 + 4 + 5 + 3.
    expect(chest.getByText("5")).toBeInTheDocument();
    expect(chest.getByText("sets a week, 20 in all")).toBeInTheDocument();
    // Each lift's own average week, as they are what the 5 is made of: 4¼ and ¾, rounded to add up to it.
    expect(rows(chest)).toEqual(["Bench Press4½", "Pec Deck½"]);
    expect(chest.getByRole("button", { name: "Bench Press, 4½ sets a week" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Chest, 5 sets a week" })).toBeInTheDocument();
  });

  // Half of a rounded average need not be what is shown beside it.
  it("shows lifts that add up to the figure, and says which count half", async () => {
    const days = [day("2026-12-01", "Hack Squat", 12), day("2026-12-02", "Leg Extension", 12), day("2026-12-03", "Bulgarian Split Squats", 9), day("2026-12-04", "Leg Press", 9)];
    mockApi({ "/api/workouts/set-counts": { first: "2026-06-01", days } });
    show();
    await userEvent.click(await screen.findByRole("button", { name: "4-week average" }));
    await userEvent.click(screen.getByRole("button", { name: "Quads, 10½ sets a week" }));
    expect(rows(await panel("Quads"))).toEqual(["Hack Squat3", "Leg Extension3", "Bulgarian Split Squats2½", "Leg Press2"]);
    await userEvent.click(screen.getByRole("button", { name: /^Inner thigh, / }));
    const thigh = await panel("Inner thigh");
    expect(rows(thigh)).toEqual(["Hack Squatcounts half1½", "Leg Presscounts half1"]);
    expect(thigh.getByRole("button", { name: "Leg Press, 1 set a week, counts half" })).toBeInTheDocument();
  });

  it("says set or sets by each lift's own figure, which is rounded with the others", async () => {
    // 1¼ a week each, shown as 1½ and 1 to add up to 2½.
    mockApi({ "/api/workouts/set-counts": { first: "2026-06-01", days: [day("2026-12-01", "Leg Extension", 5), day("2026-12-02", "Sissy Squat", 5)] } });
    show();
    await userEvent.click(await screen.findByRole("button", { name: "4-week average" }));
    const quads = await panel("Quads");
    expect(quads.getByRole("button", { name: "Leg Extension, 1½ sets a week" })).toBeInTheDocument();
    expect(quads.getByRole("button", { name: "Sissy Squat, 1 set a week" })).toBeInTheDocument();
  });

  it("says how many days it is of when time off was left out", async () => {
    mockApi({ "/api/time-off": [{ id: "o1", start_date: "2026-11-30", end_date: "2026-12-06", note: null }] });
    show();
    await userEvent.click(await screen.findByRole("button", { name: "4-week average" }));
    // Bench was logged on the 30th, so six of the seven days are empty.
    expect((await panel("Chest")).getByText("sets a week, 20 over 22 days")).toBeInTheDocument();
  });

  it("says a muscle had nothing in all that time", async () => {
    mockApi();
    show();
    await userEvent.click(await screen.findByRole("button", { name: "4-week average" }));
    await userEvent.click(screen.getByRole("button", { name: "traps" }));
    expect((await panel("Traps")).getByText("sets in 4 weeks")).toBeInTheDocument();
  });
});

describe("Muscles, before there have been 4 weeks", () => {
  const since = (first: string) => ({ "/api/workouts/set-counts": { first, days: [day(first, "Bench Press", 4), day("2026-12-14", "Bench Press", 4), day("2026-12-22", "Bench Press", 5)] } });

  it("averages the whole weeks there have been, and says how many", async () => {
    mockApi(since("2026-12-03"));
    show();
    const chest = await panel("Chest");
    expect(screen.queryByRole("button", { name: "4-week average" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "3-week average" }));
    // From the 4th: the first day of all lies outside the last 21.
    expect(chest.getByText("3", { selector: "p" })).toBeInTheDocument();
    expect(chest.getByText("sets a week, 9 in all")).toBeInTheDocument();
    const lit = (await panel("Chest")).getByRole("img", { name: /^Sets in each week/ }).querySelectorAll("path.stroke-text");
    expect(lit).toHaveLength(3);
  });

  it("has only the last 7 days until there are two", async () => {
    mockApi(since("2026-12-12"));
    show();
    await panel("Chest");
    expect(screen.queryByRole("group", { name: "Which sets" })).toBeNull();
    expect(screen.getByText("Last 7 days")).toBeInTheDocument();
  });
});

describe("Muscles, 4 weeks, rounded", () => {
  it("says set or sets by the figure shown", async () => {
    // 9 sets that only help the biceps: 4½ in all, 1.125 a week, shown as 1.
    mockApi({ "/api/workouts/set-counts": { first: "2026-06-01", days: [day("2026-12-01", "Seated Cable Row", 9)] } });
    show();
    await userEvent.click(await screen.findByRole("button", { name: "4-week average" }));
    await userEvent.click(screen.getByRole("button", { name: "Biceps, 1 set a week" }));
    expect((await panel("Biceps")).getByText("set a week, 4½ in all")).toBeInTheDocument();
  });
});

describe("Muscles, what it can't place", () => {
  it("lists the lifts it can't read, and opens one to be put right", async () => {
    mockApi({
      "/api/workouts/set-counts": { first: "2026-06-01", days: [day("2026-12-23", "Burpees", 3), day("2026-12-23", "Bench Press", 3)] },
      "/api/workouts/stats?exercise_name=Burpees": [
        { session_id: "s1", date: "2026-12-23", day_name: "Push", exercise_name: "Burpees", set_number: 1, weight_kg: 0, reps: 12, reps_left: null, reps_right: null, is_bodyweight: true },
      ],
    });
    show();
    await panel("Chest");
    await userEvent.click(screen.getByRole("button", { name: "Burpees" }));
    const sheet = within(await screen.findByRole("dialog", { name: "Burpees" }));
    expect(await sheet.findByRole("button", { name: "Say what this works" })).toBeInTheDocument();
  });

  // Until it is, "nothing for abs" may not be so. One left off the map is nothing to put right.
  it("asks about those above the figures, and lists the ones left off below them", async () => {
    mockApi({ "/api/workouts/set-counts": { first: "2026-06-01", days: ["Burpees", "Neck Curl", "Bench Press"].map((name) => day("2026-12-23", name, 3)) } });
    show();
    const figures = await screen.findByRole("region", { name: "Chest" });
    const [asked, off] = [screen.getByText(/^Not counted yet/), screen.getByText(/^Not on the map/)];
    expect(asked).toHaveTextContent("Not counted yet: Burpees");
    expect(off).toHaveTextContent("Not on the map: Neck Curl");
    expect(asked.compareDocumentPosition(figures) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(off.compareDocumentPosition(figures) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
  });

  it("names three of many, and the rest on a press", async () => {
    mockApi({ "/api/workouts/set-counts": { first: "2026-06-01", days: [1, 2, 3, 4, 5, 6].map((n) => day("2026-12-23", `Machine ${n}`, 3)) } });
    show();
    const asked = await screen.findByText(/^Not counted yet/);
    expect(asked).toHaveTextContent("Not counted yet: Machine 1, Machine 2, Machine 3 and 3 more");
    await userEvent.click(within(asked).getByRole("button", { name: "3 more" }));
    expect(asked).toHaveTextContent(/Machine 4, Machine 5 and Machine 6$/);
    expect(within(asked).getByRole("button", { name: "Machine 4" })).toHaveFocus();
  });

  // Off the map, it was in no list here, and the way back to it was in another tab.
  it("lists the lifts left off the map as well", async () => {
    mockApi({ "/api/exercises/muscles": [{ exercise_name: "Pec Deck", main: [], also: [] }] });
    show();
    expect(rows(await panel("Chest"))).toEqual(["Bench Press5"]);
    expect(screen.getByText(/^Not on the map/)).toHaveTextContent("Not on the map: Pec Deck");
  });

  it("doesn't name every muscle when that is all there was", async () => {
    mockApi({ "/api/workouts/set-counts": { first: "2026-06-01", days: [day("2026-12-23", "Burpees", 3)] } });
    show();
    expect(await screen.findByRole("button", { name: "Burpees" })).toBeInTheDocument();
    expect(screen.getByText("Nothing on the map in the last 7 days.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "chest" })).toBeNull();
  });

  // The editor asks for the profile again as it opens; waiting on that once took the sheet away, every time.
  it("still opens the editor when Settings didn't load", async () => {
    let asked = 0;
    mockApi({
      // Fails, then takes its time: an answer at once would leave no moment to be caught waiting.
      "/api/profile": () => { if (asked++ > 0) return new Promise(() => {}); throw new ApiError(500, "boom"); },
      "/api/workouts/set-counts": { first: "2026-06-01", days: [day("2026-12-23", "Burpees", 3)] },
      "/api/workouts/stats?exercise_name=Burpees": [
        { session_id: "s1", date: "2026-12-23", day_name: "Push", exercise_name: "Burpees", set_number: 1, weight_kg: 0, reps: 12, reps_left: null, reps_right: null, is_bodyweight: true },
      ],
    });
    show();
    await userEvent.click(await screen.findByRole("button", { name: "Burpees" }));
    await userEvent.click(await screen.findByRole("button", { name: "Say what this works" }));
    await vi.waitFor(() => expect(asked).toBe(2));
    await act(() => new Promise((r) => setTimeout(r, 20)));
    expect(screen.queryByRole("status", { name: "Loading your sets" })).toBeNull();
    expect(within(screen.getByRole("dialog", { name: "Burpees" })).getByRole("region", { name: "What it works" })).toBeInTheDocument();
  });

  it("counts a lift where the user says it goes", async () => {
    mockApi({ "/api/exercises/muscles": [{ exercise_name: "Bench Press", main: ["abs"], also: [] }] });
    show();
    const abs = await panel("Abs");
    expect(rows(abs)).toEqual(["Bench Press5"]);
    // Its past weeks too, and the day it was last done.
    expect(abs.getByRole("img", { name: /^Sets in each week/ })).toHaveAccessibleName(/: 0, 0, 0, 0, 0, 0, 0, 4, 4, 4, 4, 5$/);
    await userEvent.click(screen.getByRole("button", { name: "triceps" }));
    expect((await panel("Triceps")).getByText("No lift from the last 12 weeks works this.")).toBeInTheDocument();
  });

  it("says when a lift was last done under the muscle the user gave it", async () => {
    mockApi({ "/api/exercises/muscles": [{ exercise_name: "Barbell Shrugs", main: ["forearms"], also: [] }] });
    show();
    await panel("Chest");
    await userEvent.click(screen.getByRole("button", { name: "forearms" }));
    expect(rows(await panel("Forearms"))).toEqual([`Barbell ShrugsLast ${on("2026-10-20")}`]);
  });
});

describe("Muscles in high contrast", () => {
  // The lines are on black whatever the theme, where a light theme's own text colour is black too.
  it("draws the bodies in white and grey of their own", async () => {
    mockApi();
    const { container } = show();
    await panel("Chest");
    expect(container.querySelector("path[data-muscle]")!.parentElement).toHaveClass("forced-colors:[--color-text:white]", "forced-colors:[--color-accent:white]", "forced-colors:[--color-dim:gray]", "forced-colors:[--color-edge:dimgray]");
  });
});

describe("Muscles with nothing to draw", () => {
  it("says nothing was logged lately, and still answers a tap", async () => {
    mockApi({ "/api/workouts/set-counts": { first: "2026-06-01", days: [day("2026-11-02", "Bench Press", 3)] } });
    const { container } = show();
    expect(await screen.findByText(/^Nothing logged in the last 7 days\./)).toBeInTheDocument();
    expect(screen.queryByRole("region")).toBeNull();
    const svg = container.querySelector("svg")!;
    const [w, h] = [Number(svg.getAttribute("width")), Number(svg.getAttribute("height"))];
    const [x, y] = BODIES.male.front.at.chest!;
    fireEvent.click(svg, { clientX: standing("male", w, h, 4).front + (x * h) / TALL, clientY: (y * h) / TALL });
    expect(rows(await panel("Chest"))).toEqual([`Bench PressLast ${on("2026-11-02")}`]);
  });

  // Without a number, only the drawing could be pressed, and a keyboard or a screen reader can't do that.
  it("names what the last day worked, to look back at", async () => {
    mockApi({ "/api/workouts/set-counts": { first: "2026-06-01", days: [day("2026-10-30", "Leg Press", 3), day("2026-11-02", "Bench Press", 3)] } });
    show();
    const said = await screen.findByText(/^Nothing logged/);
    expect(said).toHaveTextContent(`Nothing logged in the last 7 days. Last worked ${on("2026-11-02")}: chest, front shoulder and triceps`);
    await userEvent.click(within(said).getByRole("button", { name: "triceps" }));
    expect(rows(await panel("Triceps"))).toEqual([`Bench PressLast ${on("2026-11-02")}`]);
  });

  it("doesn't say nothing was logged when what was works nothing here", async () => {
    mockApi({ "/api/workouts/set-counts": { first: "2026-06-01", days: [day("2026-12-23", "Neck Curl", 4)] } });
    show();
    expect(await screen.findByText("Nothing on the map in the last 7 days.")).toBeInTheDocument();
    expect(screen.queryByText(/Nothing logged/)).toBeNull();
  });

  // "Last trained" there was untrue: the neck was, and later.
  it.each([
    ["in these 7 days", "2026-12-23", "Nothing on the map in the last 7 days."],
    ["before them", "2026-12-17", "Nothing logged in the last 7 days."],
  ])("looks back past a later day that worked nothing here, %s", async (_when, later, said) => {
    mockApi({ "/api/workouts/set-counts": { first: "2026-06-01", days: [day("2026-12-15", "Leg Curl", 3), day(later, "Neck Curl", 4)] } });
    show();
    expect(await screen.findByText(/^Nothing (on the map|logged)/)).toHaveTextContent(`${said} Last worked ${on("2026-12-15")}: hamstrings`);
  });

  // Only 12 weeks are asked for, so "the last 7 days" would leave out that there is nothing to look back at either.
  it("says how long it has been when there is nothing in any of the weeks", async () => {
    mockApi({ "/api/workouts/set-counts": { first: "2026-06-01", days: [] } });
    show();
    expect(await screen.findByText("Nothing logged in the last 12 weeks.")).toBeInTheDocument();
  });

  it("says what will be here to someone who has logged no set at all", async () => {
    mockApi({ "/api/workouts/set-counts": { first: null, days: [] } });
    show();
    expect(await screen.findByText("Log some sets and the muscles they work will show here.")).toBeInTheDocument();
  });

  it("says so when the sets don't load, and loads them on a second try", async () => {
    let down = true;
    mockApi({ "/api/workouts/set-counts": () => { if (down) throw new ApiError(500, "boom"); return COUNTS; } });
    show();
    expect(await screen.findByText("Couldn't load your sets.")).toBeInTheDocument();
    down = false;
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await panel("Chest")).toBeTruthy();
  });

  it("says so with no signal and no sets saved, and loads them once there is one", async () => {
    mockApi();
    onlineManager.setOnline(false);
    try {
      // The user's own answers are saved: missing too, they would show the same card for the sets.
      show((qc) => qc.setQueryData(["exerciseMuscles", "u1"], []));
      expect(await screen.findByText("Couldn't load your sets.")).toBeInTheDocument();
    } finally {
      act(() => onlineManager.setOnline(true));
    }
    expect(await panel("Chest")).toBeTruthy();
  });

  // The guess in place of an answer that didn't load would count sets where the user said they don't go.
  it("says so when the user's own answers don't load, rather than fall back to the guess", async () => {
    mockApi({ "/api/exercises/muscles": () => { throw new ApiError(500, "boom"); } });
    show();
    expect(await screen.findByText("Couldn't load your sets.")).toBeInTheDocument();
    // Said once: the card, and no toast over it.
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("waits to know which body to draw", async () => {
    let tell!: (p: unknown) => void;
    mockApi({ "/api/profile": () => new Promise((r) => { tell = r; }) });
    const { container } = show();
    await vi.waitFor(() => expect(tell).toBeDefined());
    expect(await screen.findByRole("status", { name: "Loading your sets" })).toBeInTheDocument();
    tell({ map_body: "female" });
    await panel("Chest");
    expect(container.querySelector("svg path")).toHaveAttribute("d", BODIES.female.front.outline);
  });
});

describe("Muscles under a mouse", () => {
  it("lights a muscle with its number, and the number with its muscle", async () => {
    vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(820);
    mockApi();
    const { container } = show();
    await panel("Chest");
    const [number, shape] = [screen.getByRole("button", { name: "Biceps, 1½ sets" }), container.querySelector('path[data-muscle="biceps"]')!];
    // The lines between them, but for the chosen muscle's, which is always white.
    const lines = () => container.querySelectorAll("g.arrive path.stroke-text").length - 1;
    const lit = () => [shape.classList.contains("stroke-text"), !within(number).getByText("Biceps").classList.contains("text-muted"), lines() === 1];
    const leave = [
      () => fireEvent.pointerOver(screen.getByRole("button", { name: "Chest, 8 sets" }), { pointerType: "mouse" }),
      // Off the map altogether, which goes over nothing on it.
      () => fireEvent.pointerLeave(number.parentElement!),
    ];
    for (const off of leave) {
      for (const over of [within(number).getByText("Biceps"), shape]) {
        expect(lit()).toEqual([false, false, false]);
        fireEvent.pointerOver(over, { pointerType: "mouse" });
        expect(lit()).toEqual([true, true, true]);
        off();
      }
    }
    // A finger's press chooses, and would leave this lit behind it.
    fireEvent.pointerOver(shape, { pointerType: "touch" });
    expect(lit()).toEqual([false, false, false]);
  });
});

// The land's lines would run between the numbers and the body, and read as pointers.
it("keeps the land clear of the whole map", async () => {
  mockApi();
  show();
  await panel("Chest");
  expect(screen.getByRole("button", { name: "Chest, 8 sets" }).closest("[data-solid]")).not.toBeNull();
});

describe("Muscles with room for names", () => {
  afterEach(() => {
    document.documentElement.style.fontSize = "";
  });

  // jsdom lays nothing out, so the width is made up.
  it.each([
    ["names each muscle", 820, "16px", "Front shoulder4", 150],
    ["gives larger text more room", 1000, "24px", "Front shoulder4", 226],
    ["lets the names grow only as far as there is room", 820, "32px", "Front shoulder4", 245],
    ["makes them a little smaller to fit a small tablet on its side", 594, "16px", "Front shoulder4", 132],
    ["drops the names without room for that", 560, "16px", "4", 44],
  ])("%s: %i px wide, text at %s", async (_what, wide, text, said, side) => {
    vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(wide);
    document.documentElement.style.fontSize = text;
    mockApi();
    show();
    await panel("Chest");
    const number = screen.getByRole("button", { name: "Front shoulder, 4 sets" });
    expect(number).toHaveTextContent(new RegExp(`^${said}$`));
    // All the room beside the body, and a little way along its line.
    expect(number).toHaveStyle({ right: `${wide - side - 3}px` });
  });
});

describe("a muscle's weeks", () => {
  it("draws a line for every set, and half of one for a half", () => {
    const { container } = render(<WeekStacks weeks={[0, 2, 2.5]} lit={1} today="2026-12-24" />);
    const [none, two, more] = [...container.querySelectorAll("g")].map((g) => g.querySelectorAll("path")[1]!.getAttribute("d")!);
    const lengths = (d: string) => [...d.matchAll(/h([\d.]+)/g)].map((m) => Number(m[1]));
    expect(lengths(none!)).toEqual([]);
    expect(lengths(two!)).toEqual([26, 26]);
    expect(lengths(more!)).toEqual([26, 26, 13]);
  });

  it("says a week's figure where it changes, and always the latest", () => {
    const said = (weeks: number[]) => {
      const { container, unmount } = render(<WeekStacks weeks={weeks} lit={1} today="2026-12-24" />);
      const out = [...container.querySelectorAll("g")].map((g) => g.querySelector("text.figure")?.textContent ?? "");
      unmount();
      return out;
    };
    expect(said([3, 3, 10.5, 10.5, 10.5])).toEqual(["3", "", "10½", "", "10½"]);
    expect(said([4, 0, 4, 9, 6])).toEqual(["4", "", "4", "9", "6"]);
  });

  // There `muted` is as white as the weeks the figure above is of.
  it("keeps the other weeks greyer in high contrast", () => {
    const { container } = render(<WeekStacks weeks={[4, 4]} lit={1} today="2026-12-24" />);
    const [before, now] = [...container.querySelectorAll("g")].map((g) => g.querySelectorAll("path")[1]!);
    expect(before).toHaveClass("stroke-muted", "forced-colors:stroke-dim");
    expect(now).toHaveClass("stroke-text");
    expect(now).not.toHaveClass("forced-colors:stroke-dim");
  });

  it("keeps every week in sight beside one huge one", () => {
    const { container } = render(<WeekStacks weeks={[4, 200]} lit={1} today="2026-12-24" />);
    const [small] = [...container.querySelectorAll("g")].map((g) => g.querySelectorAll("path")[1]!);
    expect(Number(small!.getAttribute("stroke-width"))).toBeGreaterThanOrEqual(1);
  });

  it("names a month at the first week that starts in it", () => {
    const months = (today: string) => {
      const { unmount } = render(<WeekStacks weeks={Array(12).fill(3)} lit={1} today={today} />);
      const out = screen.getAllByText(/^[A-Z][a-z]{2}$/).map((t) => t.textContent);
      unmount();
      return out;
    };
    // The weeks start on Fridays, from 2 October: 6 November and 4 December are the first of theirs.
    expect(months("2026-12-24")).toEqual(["Oct", "Nov", "Dec"]);
    // From 25 September, and the next in October: two names there would touch.
    expect(months("2026-12-17")).toEqual(["Oct", "Nov", "Dec"]);
  });
});
