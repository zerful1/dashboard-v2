import { describe, it, expect, vi, afterEach, onTestFinished } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ExerciseSheet } from "../src/features/gym/ExerciseSheet";
import type { Exercise, LastTime, WorkoutSet } from "@dashboard/shared";
import * as apiModule from "../src/lib/api";

vi.mock("@/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }),
}));

const exercise: Exercise = { id: "e1", user_id: "u1", day_type: 1, exercise_name: "Squat", sort_order: 1 };
const aSet = (n: number, over: Partial<WorkoutSet> = {}): WorkoutSet => ({
  id: `s${n}`,
  user_id: "u1",
  session_id: "sess",
  exercise_name: "Squat",
  set_number: n,
  weight_kg: 100,
  reps: 5,
  reps_left: null,
  reps_right: null,
  is_bodyweight: false,
  ...over,
});
const lastTime = (sets: WorkoutSet[]): LastTime => ({ date: "2026-10-02", sets });

/** Mocks by path, not by call order: the house rule, though only coaching is fetched. */
function mockCoaching(result: unknown) {
  vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
    if (path.startsWith("/api/workouts/coaching")) return result;
    throw new Error(`unexpected ${path}`);
  });
}

type Props = Parameters<typeof ExerciseSheet>[0];

/** `update` re-renders with new props, as the page does when data arrives. */
function renderSheet(props: Partial<Props> = {}) {
  const onLogSet = vi.fn(async () => {});
  const onDeleteSet = vi.fn();
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const ui = (over: Partial<Props> = {}) => (
    <QueryClientProvider client={qc}>
      <ExerciseSheet exercise={exercise} todaySets={[]} last={null} onClose={vi.fn()}
        onLogSet={onLogSet} onDeleteSet={onDeleteSet} {...props} {...over} />
    </QueryClientProvider>
  );
  const { rerender } = render(ui());
  return { onLogSet, onDeleteSet, update: (over: Partial<Props>) => rerender(ui(over)) };
}

/** A table row, found by its row header ("Set 2"). */
const row = (n: number) => within(screen.getByRole("rowheader", { name: `Set ${n}` }).closest("tr")!);
const weight = () => screen.getByLabelText(/weight/i);
const added = () => screen.getByLabelText("Added (kg)");
const reps = () => screen.getByLabelText(/reps/i);
const bodyweight = () => screen.getByRole("button", { name: "Bodyweight" });
const sidesToggle = () => screen.getByRole("button", { name: /left \/ right/i });

afterEach(() => vi.restoreAllMocks());

describe("ExerciseSheet, logging", () => {
  it("logs a weighted set with the next set number", async () => {
    mockCoaching(null);
    const { onLogSet } = renderSheet({ todaySets: [aSet(1), aSet(2)] });
    expect(weight()).toHaveValue("100");
    await userEvent.clear(weight());
    await userEvent.type(weight(), "105");
    await userEvent.type(reps(), "5");
    await userEvent.click(screen.getByRole("button", { name: /add set 3/i }));
    expect(onLogSet).toHaveBeenCalledWith(105, 5, false, 3);
  });

  it("puts a set logged again back in the place of the one deleted", async () => {
    // Never set 3: the server upserts on the number, so that would overwrite it.
    mockCoaching(null);
    const { onLogSet } = renderSheet({ todaySets: [aSet(1), aSet(3)] });
    await userEvent.type(reps(), "5");
    await userEvent.click(screen.getByRole("button", { name: /add set 2/i }));
    expect(onLogSet).toHaveBeenCalledWith(100, 5, false, 2);
  });

  // The reps clear as a set is logged and last time's take their place, so the second half of a double tap logged another.
  it("logs one set for a double tap, and another for a tap after it", async () => {
    mockCoaching(null);
    let now = 10_000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const { onLogSet } = renderSheet({ last: lastTime([aSet(1, { weight_kg: 80, reps: 8 })]) });
    const add = screen.getByRole("button", { name: /add set 1/i });
    await userEvent.click(add);
    now += 200;
    await userEvent.click(add);
    expect(onLogSet).toHaveBeenCalledTimes(1);
    now += 400;
    await userEvent.click(add);
    expect(onLogSet).toHaveBeenCalledTimes(2);
  });

  // With one row gone the rest grow, and the next cross came under the finger: set 3 went too, and Undo gave back only one.
  it("deletes one set for a double tap on its cross", async () => {
    mockCoaching(null);
    let now = 10_000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const { onDeleteSet } = renderSheet({ todaySets: [aSet(1), aSet(2)] });
    await userEvent.click(screen.getByRole("button", { name: "Delete set 2" }));
    now += 200;
    await userEvent.click(screen.getByRole("button", { name: "Delete set 1" }));
    expect(onDeleteSet.mock.calls).toEqual([["s2"]]);
    now += 400;
    await userEvent.click(screen.getByRole("button", { name: "Delete set 1" }));
    expect(onDeleteSet).toHaveBeenLastCalledWith("s1");
  });

  it("logs one set while Enter is held down", async () => {
    mockCoaching(null);
    const { onLogSet } = renderSheet({ last: lastTime([aSet(1, { weight_kg: 80, reps: 8 })]) });
    fireEvent.keyDown(reps(), { key: "Enter", repeat: true });
    expect(onLogSet).not.toHaveBeenCalled();
    fireEvent.keyDown(reps(), { key: "Enter" });
    expect(onLogSet).toHaveBeenCalledTimes(1);
  });

  it("says out loud that a set was logged", async () => {
    mockCoaching(null);
    renderSheet();
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    await userEvent.type(weight(), "72.5");
    await userEvent.type(reps(), "9");
    await userEvent.click(screen.getByRole("button", { name: /add set 1/i }));
    expect(screen.getByRole("status")).toHaveTextContent("Set 1 logged, 72.5 × 9");
  });

  // Offline it was read out as logged, beside a toast saying it wasn't saved.
  it("says nothing of a set that wasn't saved", async () => {
    mockCoaching(null);
    const { onLogSet } = renderSheet();
    onLogSet.mockRejectedValueOnce(new Error("offline"));
    await userEvent.type(weight(), "72.5");
    await userEvent.type(reps(), "9{Enter}");
    expect(onLogSet).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  // Sent as they were, these came back as "Validation failed" with the number already gone.
  it.each([
    [weight, "5000", "Up to 500 kg"],
    [weight, "80kg", "Numbers only"],
    [reps, "201", "Up to 200"],
    [reps, "8.5", "Whole numbers only"],
  ])("says by the box why a number can't be logged (%#)", async (box, typed, why) => {
    mockCoaching(null);
    renderSheet({ last: lastTime([aSet(1, { weight_kg: 80, reps: 8 })]) });
    expect(screen.getByRole("button", { name: /add set 1/i })).toBeEnabled();
    await userEvent.type(box(), typed);
    expect(box()).toBeInvalid();
    expect(box()).toHaveAccessibleDescription(why);
    expect(screen.getByRole("button", { name: /add set 1/i })).toBeDisabled();
  });

  it("points a weight of 0 to Bodyweight, which logs it", async () => {
    mockCoaching(null);
    renderSheet();
    await userEvent.type(weight(), "0");
    await userEvent.type(reps(), "9");
    expect(weight()).toHaveAccessibleDescription("For no weight, turn on Bodyweight");
    expect(screen.getByRole("button", { name: /add set 1/i })).toBeDisabled();
    await userEvent.click(bodyweight());
    expect(screen.getByRole("button", { name: /add bw set 1/i })).toBeEnabled();
  });

  it("stops at the most sets the server takes, and says so", () => {
    mockCoaching(null);
    const sets = Array.from({ length: 20 }, (_, i) => aSet(i + 1));
    const { update } = renderSheet({ todaySets: sets.slice(0, 19), last: lastTime([aSet(1)]) });
    expect(screen.getByRole("button", { name: "Add set 20" })).toBeEnabled();
    update({ todaySets: sets });
    expect(screen.getByRole("button", { name: "Add set" })).toBeDisabled();
    expect(screen.getByText("20 sets is the most for one exercise.")).toBeInTheDocument();
  });

  it("logs plain bodyweight when nothing is added", async () => {
    mockCoaching(null);
    const { onLogSet } = renderSheet();
    await userEvent.click(bodyweight());
    expect(added()).toHaveValue("");
    await userEvent.type(reps(), "9");
    await userEvent.click(screen.getByRole("button", { name: /add bw set 1/i }));
    expect(onLogSet).toHaveBeenCalledWith(0, 9, true, 1);
  });

  // A selected toggle once dropped its border and shifted everything below; only the colour may differ.
  it("keeps the bodyweight toggle the same size when it is switched on", async () => {
    mockCoaching(null);
    renderSheet();
    const shape = () => bodyweight().className.split(" ").filter((c) => !/^text-(text|muted)$/.test(c));
    const off = shape();
    expect(off).toContain("min-h-11");
    await userEvent.click(bodyweight());
    expect(bodyweight()).toHaveAttribute("aria-pressed", "true");
    expect(shape()).toEqual(off);
  });

  it("requires reps, and requires weight unless bodyweight", async () => {
    mockCoaching(null);
    renderSheet();
    expect(screen.getByRole("button", { name: /add set 1/i })).toBeDisabled();
    await userEvent.type(weight(), "100");
    expect(screen.getByRole("button", { name: /add set 1/i })).toBeDisabled();
    await userEvent.type(reps(), "5");
    expect(screen.getByRole("button", { name: /add set 1/i })).toBeEnabled();
  });

  it("keeps the weight and clears the reps after logging, ready for the next set", async () => {
    mockCoaching(null);
    renderSheet();
    await userEvent.type(weight(), "100");
    await userEvent.type(reps(), "5");
    await userEvent.click(screen.getByRole("button", { name: /add set 1/i }));
    expect(weight()).toHaveValue("100");
    expect(reps()).toHaveValue("");
    // So a stray tap cannot log the same set twice.
    expect(screen.getByRole("button", { name: /add set/i })).toBeDisabled();
  });

  describe("a lift that goes up set by set", () => {
    const last = lastTime([aSet(1, { weight_kg: 60, reps: 10 }), aSet(2, { weight_kg: 80, reps: 8 }), aSet(3, { weight_kg: 100, reps: 5 })]);
    const log = async (kg: string) => {
      await userEvent.clear(weight());
      await userEvent.type(weight(), kg);
      await userEvent.type(reps(), "9");
      await userEvent.click(screen.getByRole("button", { name: /add set/i }));
    };

    // The weight stayed at 60 beside a hint of 8 reps, which were done at 80.
    it("goes on to the weight that set had last time, while today repeats it", async () => {
      mockCoaching(null);
      const { onLogSet, update } = renderSheet({ last });
      await log("60");
      expect(weight()).toHaveValue("80");
      update({ last, todaySets: [aSet(1, { weight_kg: 60, reps: 9 })] });
      expect(weight()).toHaveValue("80");
      expect(reps()).toHaveAttribute("placeholder", "8");
      expect(onLogSet).toHaveBeenLastCalledWith(60, 9, false, 1);
    });

    it("stays at a weight of its own", async () => {
      mockCoaching(null);
      renderSheet({ last });
      await log("65");
      expect(weight()).toHaveValue("65");
    });

    it("gives the weight back with the reps when the set isn't saved", async () => {
      mockCoaching(null);
      const { update } = renderSheet({ last });
      await log("60");
      update({ last, failedSet: { exercise_name: "Squat", set_number: 1, weight_kg: 60, is_bodyweight: false, reps: 9 } });
      expect(weight()).toHaveValue("60");
      expect(reps()).toHaveValue("9");
    });

    it("starts from a deleted set's weight, to do it again, unless another is typed", async () => {
      mockCoaching(null);
      const todaySets = [aSet(1, { weight_kg: 60, reps: 9 })];
      const { update } = renderSheet({ last, todaySets });
      expect(weight()).toHaveValue("80");
      await userEvent.click(screen.getByRole("button", { name: "Delete set 1" }));
      expect(weight()).toHaveValue("60");
      update({ last, todaySets: [] });
      expect(weight()).toHaveValue("60");
      update({ last, todaySets });
      await userEvent.clear(weight());
      await userEvent.type(weight(), "85");
      await userEvent.click(screen.getByRole("button", { name: "Delete set 1" }));
      expect(weight()).toHaveValue("85");
    });
  });

  // The day's own sets would change the advice with every one logged.
  it("asks for advice from before the day being logged", async () => {
    mockCoaching(null);
    renderSheet({ date: "2026-10-05" });
    await waitFor(() => expect(apiModule.api).toHaveBeenCalledWith("/api/workouts/coaching?exercise_name=Squat&before=2026-10-05"));
  });

  it("renders coaching when the API returns a recommendation", async () => {
    mockCoaching({ tag: "ADD WEIGHT", color: "green", headline: "Go up to 82.5 kg, then work back to 8" });
    renderSheet();
    expect(await screen.findByText("Add weight")).toBeInTheDocument();
    expect(screen.getByText("Go up to 82.5 kg, then work back to 8")).toBeInTheDocument();
  });

  // An overshoot is heavy, not a failure: caution, never the error red.
  it("renders an overshoot as Heavy, in caution", async () => {
    mockCoaching({
      tag: "HEAVY",
      color: "amber",
      headline: "Heavy for now — stay at 12.5 kg if it moved well, or go back to 11.3 kg and build to 8",
    });
    renderSheet();
    const tag = await screen.findByText("Heavy");
    expect(tag.parentElement).toHaveClass("border-l-caution");
    expect(tag.parentElement!.outerHTML).not.toContain("negative");
    expect(screen.getByText("Heavy for now, stay at 12.5 kg if it moved well, or go back to 11.3 kg and build to 8")).toBeInTheDocument();
  });

  it("renders nothing for coaching when the API returns null", async () => {
    mockCoaching(null);
    renderSheet();
    await waitFor(() => expect(screen.queryByText(/Add weight|Repeat|Heavy/)).toBeNull());
  });
});

describe("ExerciseSheet, last time", () => {
  it("lines today's sets up against last time's, set by set", () => {
    mockCoaching(null);
    renderSheet({
      todaySets: [aSet(1, { weight_kg: 82.5, reps: 8 }), aSet(2, { weight_kg: 82.5, reps: 7 })],
      last: lastTime([
        aSet(1, { weight_kg: 80, reps: 8 }),
        aSet(2, { weight_kg: 80, reps: 8 }),
        aSet(3, { weight_kg: 80, reps: 7 }),
        aSet(4, { weight_kg: 80, reps: 6 }),
      ]),
    });
    expect(screen.getByRole("columnheader", { name: /^Last/ })).toBeInTheDocument();
    expect(row(1).getByText("80 × 8")).toBeInTheDocument();
    expect(row(1).getByText("82.5 × 8")).toBeInTheDocument();
    expect(row(1).getByRole("button", { name: "Delete set 1" })).toBeInTheDocument();
    expect(within(screen.getByRole("group", { name: "Set 3" })).getByText("80 × 7")).toBeInTheDocument();
    expect(row(4).getByText("80 × 6")).toBeInTheDocument();
    expect(row(4).getByText("—")).toBeInTheDocument();
  });

  // Past last time's sets the bright one was a dash, with nothing to beat.
  it("lights last time's set to beat, and never a dash", () => {
    mockCoaching(null);
    const { update } = renderSheet({ last: lastTime([aSet(1), aSet(2, { reps: 7 })]), todaySets: [aSet(1)] });
    expect(row(2).getByText("100 × 7").closest("td")).toHaveClass("text-text");
    update({ last: lastTime([aSet(1)]), todaySets: [aSet(1)] });
    expect(row(2).getAllByText("—")[0]!.closest("td")).toHaveClass("text-muted");
  });

  // 210 × 9 stood larger than the 210 × 11 over it, as if it were the best of them.
  it("writes every set in one size, the one its longest needs", () => {
    mockCoaching(null);
    const at = (n: number, r: number) => aSet(n, { weight_kg: 210, reps: r });
    renderSheet({ last: lastTime([at(1, 11), at(2, 9)]), todaySets: [at(1, 9)] });
    const cells = [...screen.getByRole("table").querySelectorAll("td.figure")];
    expect(cells.map((td) => td.textContent!.replace(/\s/g, " "))).toEqual(["210 × 11", "210 × 9", "210 × 9", "—"]);
    for (const td of cells) expect(td).toHaveClass("text-(length:--set)");
    // Half the table beside the ridge and the cross, over the eight characters of "210 × 11".
    expect(screen.getByRole("table").style.getPropertyValue("--set")).toBe("min(40px, (100cqw - 112px) / 2 / 3.28)");
  });

  // On a phone "32.5 × L10 R10" pushed its own cross off the screen.
  it("writes the reps under the weight when a set is too long for its half, and only then", () => {
    mockCoaching(null);
    const sides = (n: number) => aSet(n, { weight_kg: 32.5, reps: 10, reps_left: 10, reps_right: 10 });
    renderSheet({ last: lastTime([aSet(1, { weight_kg: 30, reps: 8 })]), todaySets: [sides(1)] });
    const lines = (td: Element) => [...td.querySelectorAll("span.block")].map((s) => s.textContent);
    const cells = [...screen.getByRole("table").querySelectorAll("td.figure")];
    expect(cells.slice(0, 2).map(lines)).toEqual([["30 × 8"], ["32.5 ×", "L10\u00a0R10"]]);
    // Read out as one set all the same.
    expect(cells[1]).toHaveTextContent("32.5 × L10 R10");
  });

  // Written smaller, a longer number pulled Add set up by 50 px on a desktop while it was being typed.
  it("keeps what is under the big numbers in its place, however long they are", async () => {
    mockCoaching(null);
    renderSheet({ last: lastTime([aSet(1, { weight_kg: 55, reps: 10 })]) });
    const kg = screen.getByRole("textbox", { name: "Weight (kg)" });
    const row = kg.parentElement!.parentElement!;
    const [now, usual] = ["--now", "--usual"].map((v) => () => row.style.getPropertyValue(v)) as [() => string, () => string];
    const set = usual();
    // The row leaves above the numbers what they lose in height, so they stand on one line.
    expect(row).toHaveClass("text-(length:--now)", "pt-[calc(0.84*var(--usual)-0.84em)]");
    expect(now()).toBe(set);
    await userEvent.clear(kg);
    await userEvent.type(kg, "5");
    expect([now(), usual()]).toEqual([set, set]);
    await userEvent.type(kg, "02.5");
    expect(usual()).toBe(set);
    expect(now()).not.toBe(set);
  });

  it("shows a deleted set as a gap, to be filled next, with the sets after it still below", () => {
    mockCoaching(null);
    renderSheet({ todaySets: [aSet(1), aSet(3)], last: lastTime([aSet(1), aSet(2, { reps: 7 })]) });
    expect(row(2).getByText("100 × 7")).toBeInTheDocument();
    expect(row(2).getByText("—")).toBeInTheDocument();
    expect(row(2).queryByRole("button", { name: /delete/i })).toBeNull();
    expect(row(3).getByRole("button", { name: "Delete set 3" })).toBeInTheDocument();
    expect(within(screen.getByRole("group", { name: "Set 2" })).getByText("100 × 7")).toBeInTheDocument();
  });

  it("says when last time had no set of that number", () => {
    mockCoaching(null);
    renderSheet({ todaySets: [aSet(1)], last: lastTime([aSet(1)]) });
    expect(screen.getByRole("group", { name: "Set 2" })).toHaveTextContent("No set 2 last time");
  });

  // The cross goes with its set, and the focus fell to the top of the page.
  it("moves the focus from a deleted set to the one to log next", async () => {
    mockCoaching(null);
    renderSheet({ todaySets: [aSet(1)] });
    await userEvent.click(row(1).getByRole("button", { name: "Delete set 1" }));
    expect(screen.getByRole("group", { name: "Set 2" })).toHaveFocus();
  });

  it("deletes a set from its row", async () => {
    mockCoaching(null);
    const { onDeleteSet } = renderSheet({ todaySets: [aSet(1)] });
    await userEvent.click(row(1).getByRole("button", { name: "Delete set 1" }));
    expect(onDeleteSet).toHaveBeenCalledWith("s1");
  });

  // Brushed by a thumb mid-set, the figure itself must do nothing.
  it("deletes from the cross alone, not from the set's own figure", async () => {
    mockCoaching(null);
    const { onDeleteSet } = renderSheet({ todaySets: [aSet(1)] });
    await userEvent.click(row(1).getByText("100 × 5"));
    expect(onDeleteSet).not.toHaveBeenCalled();
    expect(row(1).getByRole("button", { name: "Delete set 1" })).toBeInTheDocument();
  });

  it("can't delete a set still saving, whose id the server never issued", async () => {
    mockCoaching(null);
    const { onDeleteSet } = renderSheet({ todaySets: [aSet(1, { id: "optimistic-Squat-1" })] });
    const del = row(1).getByRole("button", { name: "Delete set 1" });
    expect(del).toBeDisabled();
    await userEvent.click(del);
    expect(onDeleteSet).not.toHaveBeenCalled();
  });

  // The reps come back only to the sheet they were typed in.
  it("refills the reps when Add set fails, for that exercise only", async () => {
    mockCoaching(null);
    const { update } = renderSheet();
    await userEvent.type(weight(), "100");
    await userEvent.type(reps(), "5");
    await userEvent.click(screen.getByRole("button", { name: /add set 1/i }));
    expect(reps()).toHaveValue("");
    update({ failedSet: { exercise_name: "Bench Press", set_number: 1, weight_kg: 60, is_bodyweight: false, reps: 5 } });
    expect(reps()).toHaveValue("");
    update({ failedSet: { exercise_name: "Squat", set_number: 1, weight_kg: 100, is_bodyweight: false, reps: 5 } });
    expect(reps()).toHaveValue("5");
  });

  // The answer was lost on the way back. The set stood in its row and in the boxes, and Add set would have logged it again.
  it("takes the reps away again when the set turns out to be saved", async () => {
    mockCoaching(null);
    const { update } = renderSheet();
    const failedSet = { exercise_name: "Squat", set_number: 1, weight_kg: 100, is_bodyweight: false, reps: 5 };
    update({ failedSet });
    expect(reps()).toHaveValue("5");
    update({ failedSet, todaySets: [aSet(1)] });
    expect(reps()).toHaveValue("");
    // Deleted after that, it doesn't come back into the boxes a second time.
    update({ failedSet, todaySets: [] });
    expect(reps()).toHaveValue("");
  });

  it("gives nothing back when the list already has the set", async () => {
    mockCoaching(null);
    const { update } = renderSheet();
    await userEvent.type(reps(), "8");
    update({ failedSet: { exercise_name: "Squat", set_number: 1, weight_kg: 100, is_bodyweight: false, reps: 5 }, todaySets: [aSet(1)] });
    expect(reps()).toHaveValue("8");
  });

  it("refills both sides when a set logged per side fails", async () => {
    mockCoaching(null);
    const { update } = renderSheet();
    await userEvent.click(sidesToggle());
    update({ failedSet: { exercise_name: "Squat", set_number: 1, weight_kg: 100, is_bodyweight: false, reps: { left: 7, right: 8 } } });
    expect(screen.getByLabelText("Left")).toHaveValue("7");
    expect(screen.getByLabelText("Right")).toHaveValue("8");
  });

  // 'Nothing last time' is not 'First time' while today's sets may still hold this exercise.
  it("says nothing about a first time while today's sets load", () => {
    mockCoaching(null);
    const { update } = renderSheet({ todayPending: true });
    expect(screen.queryByText(/First time/)).toBeNull();
    update({ todayPending: false });
    expect(screen.getByText("First time on this one. Nothing to compare yet.")).toBeInTheDocument();
  });

  it("shows no times sign between two empty lines, and has it once a number is typed", async () => {
    mockCoaching(null);
    renderSheet();
    const sign = screen.getByText("×").parentElement!;
    expect(sign).toHaveClass("invisible");
    await userEvent.type(weight(), "6");
    expect(sign).not.toHaveClass("invisible");
  });

  it("shows only the set-1 block the first time", () => {
    mockCoaching(null);
    renderSheet();
    expect(screen.getByText("First time on this one. Nothing to compare yet.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByRole("group", { name: "Set 1" })).toHaveTextContent("No last time");
  });

  it("leaves the Last column out when there is no last time", () => {
    mockCoaching(null);
    renderSheet({ todaySets: [aSet(1)] });
    expect(screen.getByRole("columnheader", { name: "Today" })).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: /^Last/ })).toBeNull();
    expect(screen.queryByText(/First time/)).toBeNull();
  });

  it("heads the sets with the day they are for, when that isn't today", () => {
    mockCoaching(null);
    renderSheet({ todaySets: [aSet(1)], day: "Wed 7 Oct" });
    expect(screen.getByRole("columnheader", { name: "Wed 7 Oct" })).toBeInTheDocument();
    expect(screen.queryByText("Today")).toBeNull();
  });

  it("starts from the previous set's weight, with last time's reps as the hint", () => {
    mockCoaching(null);
    renderSheet({
      todaySets: [aSet(1, { weight_kg: 82.5, reps: 8 })],
      last: lastTime([aSet(1, { weight_kg: 80, reps: 8 }), aSet(2, { weight_kg: 80, reps: 7 })]),
    });
    expect(weight()).toHaveValue("82.5");
    expect(reps()).toHaveValue("");
    expect(reps()).toHaveAttribute("placeholder", "7");
  });

  it("hints last time's weight and reps before the first set", () => {
    mockCoaching(null);
    renderSheet({ last: lastTime([aSet(1, { weight_kg: 80, reps: 8 })]) });
    expect(weight()).toHaveValue("");
    expect(weight()).toHaveAttribute("placeholder", "80");
    expect(reps()).toHaveAttribute("placeholder", "8");
  });

  it("starts with bodyweight on after a bodyweight set today", () => {
    mockCoaching(null);
    renderSheet({ todaySets: [aSet(1, { is_bodyweight: true, weight_kg: 0, reps: 10 })] });
    expect(bodyweight()).toHaveAttribute("aria-pressed", "true");
  });

  it("follows last time's bodyweight when it loads late, until the switch is touched", async () => {
    mockCoaching(null);
    const bw = lastTime([aSet(1, { is_bodyweight: true, weight_kg: 0, reps: 10 })]);
    const { update } = renderSheet();
    expect(bodyweight()).toHaveAttribute("aria-pressed", "false");
    update({ last: bw });
    expect(bodyweight()).toHaveAttribute("aria-pressed", "true");
    // The user turns it off. Data changing afterwards must not overrule them.
    await userEvent.click(bodyweight());
    update({ last: null });
    update({ last: bw });
    expect(bodyweight()).toHaveAttribute("aria-pressed", "false");
  });

  it("keeps what you typed when last time arrives after the sheet opened", async () => {
    mockCoaching(null);
    const { update } = renderSheet();
    await userEvent.type(weight(), "90");
    await userEvent.type(reps(), "6");
    update({ last: lastTime([aSet(1, { weight_kg: 80, reps: 8 })]) });
    expect(weight()).toHaveValue("90");
    expect(reps()).toHaveValue("6");
  });

  // Until last time has loaded, the sheet must not claim there is none, nor rebuild the inputs on arrival.
  it("says nothing about last time while it loads", () => {
    mockCoaching(null);
    const { update } = renderSheet({ lastUnknown: true });
    expect(screen.queryByText(/First time/)).toBeNull();
    expect(screen.getByRole("group", { name: "Set 1" })).not.toHaveTextContent(/last time/i);
    // The positive complement: once loaded and empty, it says so.
    update({ lastUnknown: false });
    expect(screen.getByText("First time on this one. Nothing to compare yet.")).toBeInTheDocument();
  });

  it("keeps the inputs, and the focus, when last time arrives", async () => {
    mockCoaching(null);
    const { update } = renderSheet({ lastUnknown: true });
    const input = weight();
    await userEvent.type(input, "90");
    expect(input).toHaveFocus();
    update({ lastUnknown: false, last: lastTime([aSet(1, { weight_kg: 80, reps: 8 })]) });
    expect(weight()).toBe(input);
    expect(input).toHaveFocus();
    expect(input).toHaveValue("90");
  });

  it("keeps a typed weight when a bodyweight last time arrives late", async () => {
    mockCoaching(null);
    const { update } = renderSheet({ lastUnknown: true });
    await userEvent.type(weight(), "90");
    update({ lastUnknown: false, last: lastTime([aSet(1, { is_bodyweight: true, weight_kg: 0, reps: 10 })]) });
    expect(bodyweight()).toHaveAttribute("aria-pressed", "false");
    expect(weight()).toBeEnabled();
    expect(weight()).toHaveValue("90");
  });

  it("keeps the set being logged in view, on open and after each Add set", () => {
    mockCoaching(null);
    // jsdom has no scrollIntoView, so the sheet must call it optionally.
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    try {
      const { update } = renderSheet({ last: lastTime([aSet(1), aSet(2)]) });
      expect(scroll).toHaveBeenCalledTimes(1);
      expect(scroll.mock.contexts[0]).toBe(screen.getByRole("group", { name: "Set 1" }));
      update({ todaySets: [aSet(1)] });
      expect(scroll).toHaveBeenCalledTimes(2);
      expect(scroll.mock.contexts[1]).toBe(screen.getByRole("group", { name: "Set 2" }));
    } finally {
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    }
  });
});

// On a laptop the fourth set landed under the window's edge, and nothing on the screen said it had.
describe("ExerciseSheet, in a desktop's page", () => {
  it("brings the panel up when the set just logged is out of sight, and not otherwise", async () => {
    mockCoaching(null);
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    onTestFinished(() => void delete (Element.prototype as Partial<Element>).scrollIntoView);
    let bottom = window.innerHeight + 30;
    vi.spyOn(HTMLTableRowElement.prototype, "getBoundingClientRect").mockImplementation(() => ({ bottom }) as DOMRect);
    let now = 10_000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const { update } = renderSheet({ panel: true, last: lastTime([aSet(1), aSet(2), aSet(3)]) });
    const add = async (sets: number) => {
      now += 1000;
      await userEvent.click(screen.getByRole("button", { name: `Add set ${sets}` }));
      update({ panel: true, todaySets: Array.from({ length: sets }, (_, i) => aSet(i + 1)) });
    };
    expect(scroll).not.toHaveBeenCalled();
    await add(1);
    expect(scroll.mock.contexts).toEqual([screen.getByRole("region", { name: "Squat" })]);
    bottom = 400;
    await add(2);
    expect(scroll).toHaveBeenCalledTimes(1);
  });
});

// Deferred from #32: an empty field takes its hint, and a sheet opened before today's sets mustn't number 1.
describe("ExerciseSheet, the hints count as values", () => {
  it("logs set 1 from last time's hints with nothing typed", async () => {
    mockCoaching(null);
    const { onLogSet } = renderSheet({ last: lastTime([aSet(1, { weight_kg: 80, reps: 8 })]) });
    await userEvent.click(screen.getByRole("button", { name: /add set 1/i }));
    expect(onLogSet).toHaveBeenCalledWith(80, 8, false, 1);
  });

  it("clicks through every set the same way, each from its own hint", async () => {
    mockCoaching(null);
    const last = lastTime([aSet(1, { weight_kg: 80, reps: 8 }), aSet(2, { weight_kg: 80, reps: 7 })]);
    let now = 10_000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const { onLogSet, update } = renderSheet({ last });
    await userEvent.click(screen.getByRole("button", { name: /add set 1/i }));
    now += 1000;
    update({ last, todaySets: [aSet(1, { weight_kg: 80, reps: 8 })] });
    await userEvent.click(screen.getByRole("button", { name: /add set 2/i }));
    expect(onLogSet).toHaveBeenLastCalledWith(80, 7, false, 2);
  });

  it("takes a typed number over its hint", async () => {
    mockCoaching(null);
    const { onLogSet } = renderSheet({ last: lastTime([aSet(1, { weight_kg: 80, reps: 8 })]) });
    await userEvent.type(reps(), "10");
    await userEvent.click(screen.getByRole("button", { name: /add set 1/i }));
    expect(onLogSet).toHaveBeenCalledWith(80, 10, false, 1);
  });

  it("logs each side from its hint when Left / right is on", async () => {
    mockCoaching(null);
    const { onLogSet } = renderSheet({
      last: lastTime([aSet(1, { weight_kg: 20, reps: 10, reps_left: 10, reps_right: 9 })]),
    });
    await userEvent.click(screen.getByRole("button", { name: /add set 1/i }));
    expect(onLogSet).toHaveBeenCalledWith(20, { left: 10, right: 9 }, false, 1);
  });

  // Android's number keyboard has an action key that presses Enter: first moves across, next logs.
  it("moves from weight to reps on Enter, and logs on the next", async () => {
    mockCoaching(null);
    const { onLogSet } = renderSheet({ last: lastTime([aSet(1, { weight_kg: 80, reps: 8 })]) });
    await userEvent.click(weight());
    await userEvent.keyboard("{Enter}");
    expect(reps()).toHaveFocus();
    expect(onLogSet).not.toHaveBeenCalled();
    await userEvent.keyboard("{Enter}");
    expect(onLogSet).toHaveBeenCalledWith(80, 8, false, 1);
  });

  it("moves weight, left, right on Enter when Left / right is on, and logs from right", async () => {
    mockCoaching(null);
    const { onLogSet } = renderSheet({
      last: lastTime([aSet(1, { weight_kg: 20, reps: 10, reps_left: 10, reps_right: 9 })]),
    });
    await userEvent.click(weight());
    await userEvent.keyboard("{Enter}");
    expect(screen.getByLabelText("Left")).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    expect(screen.getByLabelText("Right")).toHaveFocus();
    expect(onLogSet).not.toHaveBeenCalled();
    await userEvent.keyboard("{Enter}");
    expect(onLogSet).toHaveBeenCalledWith(20, { left: 10, right: 9 }, false, 1);
  });

  it("labels the keyboard's action key Next, then Done", () => {
    mockCoaching(null);
    renderSheet();
    expect(weight()).toHaveAttribute("enterkeyhint", "next");
    expect(reps()).toHaveAttribute("enterkeyhint", "done");
  });

  it("still needs a number where there is no hint", () => {
    mockCoaching(null);
    renderSheet();
    expect(screen.getByRole("button", { name: /add set 1/i })).toBeDisabled();
  });
});

describe("ExerciseSheet, before today's sets load", () => {
  it("won't log a set, or number it, until today's sets are in", async () => {
    mockCoaching(null);
    const { onLogSet, update } = renderSheet({ todayPending: true });
    await userEvent.type(weight(), "90");
    await userEvent.type(reps(), "6{Enter}");
    expect(onLogSet).not.toHaveBeenCalled();
    expect(screen.getByRole("group", { name: "Next set" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add set" })).toBeDisabled();
    // The positive complement: once they are, it logs after the real set 1.
    update({ todayPending: false, todaySets: [aSet(1)] });
    await userEvent.click(screen.getByRole("button", { name: "Add set 2" }));
    expect(onLogSet).toHaveBeenCalledWith(90, 6, false, 2);
  });

  // Following today's sets past their arrival moved the weight when a set was deleted to redo it.
  it("keeps the weight when a set is deleted to redo it", () => {
    mockCoaching(null);
    const sets = [aSet(1, { weight_kg: 80 }), aSet(2, { weight_kg: 80 }), aSet(3, { weight_kg: 85 })];
    const { update } = renderSheet({ todaySets: sets });
    expect(weight()).toHaveValue("85");
    update({ todaySets: sets.slice(0, 2) });
    expect(weight()).toHaveValue("85");
  });

  it("fills the weight in from today's sets when they arrive after opening", () => {
    mockCoaching(null);
    const { update } = renderSheet({ todayPending: true });
    expect(weight()).toHaveValue("");
    update({ todayPending: false, todaySets: [aSet(1, { weight_kg: 82.5 })] });
    expect(weight()).toHaveValue("82.5");
  });
});

describe("ExerciseSheet, left / right", () => {
  const sidedSet = (over: Partial<WorkoutSet> = {}) => aSet(1, { reps: 7, reps_left: 7, reps_right: 8, ...over });

  it("logs both sides when Left / right is on, and needs both", async () => {
    mockCoaching(null);
    const { onLogSet } = renderSheet();
    await userEvent.click(sidesToggle());
    await userEvent.type(weight(), "20");
    await userEvent.type(screen.getByLabelText("Left"), "7");
    expect(screen.getByRole("button", { name: /add set 1/i })).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Right"), "8");
    await userEvent.click(screen.getByRole("button", { name: /add set 1/i }));
    expect(onLogSet).toHaveBeenCalledWith(20, { left: 7, right: 8 }, false, 1);
    expect(screen.getByLabelText("Left")).toHaveValue("");
  });

  it("switches itself on for an exercise named Unilateral", () => {
    mockCoaching(null);
    renderSheet({ exercise: { ...exercise, exercise_name: "Unilateral Machine Row" } });
    expect(sidesToggle()).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Left")).toBeInTheDocument();
  });

  it("switches itself on when last time was logged per side, and hints each side", () => {
    mockCoaching(null);
    renderSheet({ last: lastTime([sidedSet()]) });
    expect(sidesToggle()).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Left")).toHaveAttribute("placeholder", "7");
    expect(screen.getByLabelText("Right")).toHaveAttribute("placeholder", "8");
  });

  // The sheet closes between exercises and iOS drops the app during rest, so a choice must survive reopening.
  it("switches itself on when this session already has a set logged per side", () => {
    mockCoaching(null);
    renderSheet({ todaySets: [sidedSet()] });
    expect(sidesToggle()).toHaveAttribute("aria-pressed", "true");
  });

  it("stays off for a plain exercise with a plain last time", () => {
    mockCoaching(null);
    renderSheet({ last: lastTime([aSet(1)]) });
    expect(sidesToggle()).toHaveAttribute("aria-pressed", "false");
    expect(reps()).toBeInTheDocument();
  });

  it("follows last time when it loads after the sheet opened, until the switch is touched", async () => {
    mockCoaching(null);
    const { update } = renderSheet();
    expect(sidesToggle()).toHaveAttribute("aria-pressed", "false");
    update({ last: lastTime([sidedSet()]) });
    expect(sidesToggle()).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(sidesToggle());
    update({ last: null });
    update({ last: lastTime([sidedSet()]) });
    expect(sidesToggle()).toHaveAttribute("aria-pressed", "false");
  });

  it("shows both sides of a set logged that way", () => {
    mockCoaching(null);
    renderSheet({ todaySets: [sidedSet()] });
    expect(screen.getByRole("row", { name: /^Set 1/ })).toHaveTextContent("100 × L7 R8");
  });
});

describe("ExerciseSheet, added weight", () => {
  const bw = (n: number, kg: number, over: Partial<WorkoutSet> = {}) => aSet(n, { is_bodyweight: true, weight_kg: kg, reps: 8, ...over });
  const bwToggle = bodyweight;
  const add = () => screen.getByRole("button", { name: /^add/i });

  it("logs the weight added to a bodyweight set, and keeps it for the next", async () => {
    mockCoaching(null);
    const { onLogSet } = renderSheet();
    await userEvent.click(bwToggle());
    await userEvent.type(added(), "10");
    await userEvent.type(reps(), "6");
    await userEvent.click(add());
    expect(onLogSet).toHaveBeenCalledWith(10, 6, true, 1);
    expect(added()).toHaveValue("10");
  });

  it("never carries a typed weight over as added weight, nor back", async () => {
    mockCoaching(null);
    const { onLogSet } = renderSheet({ last: lastTime([aSet(1, { weight_kg: 80, reps: 8 })]) });
    await userEvent.type(weight(), "90");
    await userEvent.click(bwToggle());
    expect(added()).toHaveValue("");
    // Nor last time's ordinary weight, as a hint would.
    expect(added()).toHaveAttribute("placeholder", "0");
    await userEvent.click(add());
    expect(onLogSet).toHaveBeenLastCalledWith(0, 8, true, 1);
    await userEvent.type(added(), "5");
    await userEvent.click(bwToggle());
    expect(weight()).toHaveValue("90");
  });

  it("starts from last time's added weight, and from today's once there is one", () => {
    mockCoaching(null);
    const last = lastTime([bw(1, 10), bw(2, 10)]);
    const { update } = renderSheet({ last });
    expect(added()).toHaveValue("10");
    update({ last, todaySets: [bw(1, 12.5)] });
    expect(added()).toHaveValue("12.5");
  });

  it("logs plain bodyweight once last time's added weight is cleared", async () => {
    mockCoaching(null);
    const last = lastTime([bw(1, 10)]);
    const { onLogSet, update } = renderSheet({ last });
    await userEvent.clear(added());
    // Cleared is a choice: data arriving again does not refill it.
    update({ last: null });
    update({ last });
    expect(added()).toHaveValue("");
    await userEvent.click(add());
    expect(onLogSet).toHaveBeenCalledWith(0, 8, true, 1);
  });

  it("fills in a last time that loads late, unless something was typed", async () => {
    mockCoaching(null);
    const { update } = renderSheet({ lastUnknown: true });
    update({ lastUnknown: false, last: lastTime([bw(1, 10)]) });
    expect(added()).toHaveValue("10");
  });

  it("keeps a typed added weight, and bodyweight on, when last time loads late", async () => {
    mockCoaching(null);
    const { update } = renderSheet({ lastUnknown: true, todaySets: [] });
    await userEvent.click(bwToggle());
    await userEvent.type(added(), "5");
    update({ lastUnknown: false, last: lastTime([bw(1, 10)]) });
    expect(added()).toHaveValue("5");
    update({ last: lastTime([aSet(1)]) });
    expect(added()).toHaveValue("5");
  });

  it("does not move the field when the set logged from it is deleted", async () => {
    mockCoaching(null);
    const last = lastTime([bw(1, 10)]);
    const { update } = renderSheet({ last, todaySets: [bw(1, 15)] });
    expect(added()).toHaveValue("15");
    await userEvent.click(add());
    update({ last, todaySets: [] });
    expect(added()).toHaveValue("15");
  });

  // The correction: logged earlier with the wrong reps, deleted and logged again.
  it("does not move the field when an earlier set is deleted", async () => {
    mockCoaching(null);
    const last = lastTime([bw(1, 10)]);
    const { onLogSet, update } = renderSheet({ last, todaySets: [bw(1, 15)] });
    await userEvent.click(screen.getByRole("button", { name: "Delete set 1" }));
    update({ last, todaySets: [] });
    expect(added()).toHaveValue("15");
    await userEvent.click(add());
    expect(onLogSet).toHaveBeenCalledWith(15, 8, true, 1);
  });

  // Deleting the one ordinary set turns bodyweight on, so Added must be the bodyweight set's, not blank.
  it("follows the set before when an ordinary set is deleted", async () => {
    mockCoaching(null);
    const { onLogSet, update } = renderSheet({ todaySets: [bw(1, 10), aSet(2)] });
    await userEvent.click(screen.getByRole("button", { name: "Delete set 2" }));
    update({ todaySets: [bw(1, 10)] });
    expect(added()).toHaveValue("10");
    await userEvent.type(reps(), "6");
    await userEvent.click(add());
    expect(onLogSet).toHaveBeenCalledWith(10, 6, true, 2);
  });

  it("refuses a negative added weight", async () => {
    mockCoaching(null);
    renderSheet({ last: lastTime([bw(1, 0)]) });
    expect(add()).toBeEnabled();
    await userEvent.type(added(), "-5");
    expect(add()).toBeDisabled();
  });
});

// A number input in an English locale drops the comma, so "22,5" was saved as 225.
describe("ExerciseSheet, the weight box", () => {
  it.each([
    ["weighted", false],
    ["added", true],
  ])("reads a comma as a decimal point (%s)", async (_name, bw) => {
    mockCoaching(null);
    const { onLogSet } = renderSheet();
    if (bw) await userEvent.click(bodyweight());
    const box = bw ? added() : weight();
    expect(box).toHaveAttribute("type", "text");
    expect(box).toHaveAttribute("inputmode", "decimal");
    await userEvent.clear(box);
    await userEvent.type(box, "22,5");
    await userEvent.type(reps(), "5");
    await userEvent.click(screen.getByRole("button", { name: /set 1/i }));
    expect(onLogSet).toHaveBeenCalledWith(22.5, 5, bw, 1);
  });

  it("still steps by half a kilo with the arrow keys, never below nothing", async () => {
    mockCoaching(null);
    renderSheet({ todaySets: [aSet(1)] });
    await userEvent.type(weight(), "{ArrowUp}");
    expect(weight()).toHaveValue("100.5");
    await userEvent.type(weight(), "{ArrowDown}{ArrowDown}");
    expect(weight()).toHaveValue("99.5");
    await userEvent.clear(weight());
    await userEvent.type(weight(), "{ArrowDown}");
    expect(weight()).toHaveValue("0");
  });

  it("leaves an arrow held with Alt to the browser", () => {
    mockCoaching(null);
    renderSheet({ todaySets: [aSet(1)] });
    expect(fireEvent.keyDown(weight(), { key: "ArrowUp", altKey: true })).toBe(true);
    expect(weight()).toHaveValue("100");
  });
});
