import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EXERCISE_NAME_MAX, type Exercise, type WorkoutSet } from "@dashboard/shared";
import { ExerciseList } from "../src/features/gym/ExerciseList";
import { Announcer } from "../src/components/ui/Announcer";

const ex = (name: string, i = 0): Exercise => ({ id: `e${i}`, user_id: "u1", day_type: 2, exercise_name: name, sort_order: i });
const HISTORY = [
  "Bench Press", "Close Grip T Bar Row", "Lat Pulldown", "Machine Row", "Reverse Curl",
  "T Bar Row", "Unilateral Machine Row", "Unilateral Reverse Curl",
];

function renderList(exercises: Exercise[] = [ex("Lat Pulldown")]) {
  const onAdd = vi.fn();
  render(
    <ExerciseList exercises={exercises} sets={[]} lastTimes={new Map()} editMode historyNames={HISTORY}
      onOpen={vi.fn()} onDelete={vi.fn()} onReorder={vi.fn()} onRename={vi.fn()} onAdd={onAdd} />,
  );
  return onAdd;
}
const box = () => screen.getByLabelText("New exercise name");
const suggestions = () => screen.queryByRole("list", { name: "Suggestions" });

describe("the road", () => {
  // From a heavy last lift it runs back to the edge, and went through the first cardio's name.
  it("says where the stop after the exercises has its words clear of it", () => {
    const after = (weight_kg: number) => {
      const set: WorkoutSet = { id: "s", session_id: "w", user_id: "u1", exercise_name: "Shrug", set_number: 1, weight_kg, reps: 8, reps_left: null, reps_right: null, is_bodyweight: false };
      const { getByText, unmount } = render(
        <ExerciseList exercises={[ex("Shrug")]} sets={[set]} lastTimes={new Map()} editMode={false} historyNames={[]}
          onOpen={vi.fn()} onDelete={vi.fn()} onReorder={vi.fn()} onRename={vi.fn()} onAdd={vi.fn()}><p>Cardio</p></ExerciseList>,
      );
      const px = parseFloat(getByText("Cardio").parentElement!.style.getPropertyValue("--after"));
      unmount();
      return px;
    };
    expect(after(5)).toBe(42);
    expect(after(140)).toBeGreaterThan(70);
  });
});

describe("ExerciseList suggestions", () => {
  // Any case, so "t bar" finds "T Bar Row".
  it("suggests names from history as you type, and adds one on tap", async () => {
    const onAdd = renderList();
    await userEvent.type(box(), "t bar");
    const list = within(suggestions()!);
    expect(list.getAllByRole("button").map((b) => b.textContent)).toEqual(["Close Grip T Bar Row", "T Bar Row"]);
    await userEvent.click(list.getByRole("button", { name: "T Bar Row" }));
    expect(onAdd).toHaveBeenCalledWith("T Bar Row");
    expect(box()).toHaveValue("");
  });

  // A phone capitalises "T bar row" and stats match names exactly.
  it("adds a typed name in the history's spelling when only the case differs", async () => {
    const onAdd = renderList();
    await userEvent.type(box(), "t bar row{Enter}");
    expect(onAdd).toHaveBeenCalledWith("T Bar Row");
  });

  it("adds a new name as typed", async () => {
    const onAdd = renderList();
    await userEvent.type(box(), "Cable Curl{Enter}");
    expect(onAdd).toHaveBeenCalledWith("Cable Curl");
  });

  it("takes a name no longer than can be saved, and as it was typed", () => {
    renderList();
    expect(box()).toHaveAttribute("maxlength", String(EXERCISE_NAME_MAX));
    // Autocorrect made another lift of a name it didn't know.
    expect(box()).toHaveAttribute("autocorrect", "off");
  });

  it("leaves out names already on the day", async () => {
    renderList();
    await userEvent.type(box(), "pulld");
    expect(suggestions()).toBeNull();
  });

  // They came in under the box, behind a phone's keyboard.
  it("brings the suggestions into view as they appear, and not at every letter", async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    renderList();
    await userEvent.type(box(), "row");
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll.mock.contexts[0]).toBe(suggestions());
    delete (Element.prototype as Partial<Element>).scrollIntoView;
  });

  it("shows nothing until something is typed, and at most five", async () => {
    renderList([]);
    expect(suggestions()).toBeNull();
    await userEvent.type(box(), "r");
    expect(within(suggestions()!).getAllByRole("button")).toHaveLength(5);
  });
});

describe("the road beside the stops", () => {
  // It ran through "BW+5 × 12" on its way to a heavier lift.
  it("leaves the road room beside a stop's words when the next one is far to the east", () => {
    const at = (kg: number) => ({ date: "2026-09-01", sets: [{ id: "s", session_id: "x", user_id: "u1", exercise_name: "", set_number: 1, weight_kg: kg, reps: 8, is_bodyweight: false, reps_left: null, reps_right: null } as WorkoutSet] });
    render(
      <ExerciseList exercises={[ex("Curl", 0), ex("Squat", 1), ex("Row", 2)]} sets={[]} lastTimes={new Map([["Curl", at(10)], ["Squat", at(100)], ["Row", at(90)]]) as never} editMode={false}
        historyNames={[]} onOpen={vi.fn()} onDelete={vi.fn()} onReorder={vi.fn()} onRename={vi.fn()} onAdd={vi.fn()} />,
    );
    const stop = (name: string) => {
      const row = screen.getByRole("button", { name: new RegExp(`^${name}`) });
      return [parseInt(row.querySelector<HTMLElement>("[data-node]")!.style.left), parseInt(row.querySelector<HTMLElement>("[style*=margin-left]")!.style.marginLeft)];
    };
    const [[curl, curlWords], [squat, squatWords]] = [stop("Curl"), stop("Squat")] as [[number, number], [number, number]];
    // The road has gone two fifths of the way by the foot of Curl's words.
    expect(curlWords).toBeGreaterThan(curl + (squat - curl) * 0.4 + 8);
    expect(squatWords).toBe(squat + 24);
  });
});

describe("ExerciseList, last time loading", () => {
  const view = (lastUnknown: boolean) =>
    render(
      <ExerciseList exercises={[ex("Lat Pulldown")]} sets={[]} lastTimes={new Map()} lastUnknown={lastUnknown} editMode={false}
        historyNames={[]} onOpen={vi.fn()} onDelete={vi.fn()} onReorder={vi.fn()} onRename={vi.fn()} onAdd={vi.fn()} />,
    );

  it("says nothing about last time while it loads", () => {
    view(true);
    expect(screen.getByText("Lat Pulldown")).toBeInTheDocument();
    expect(screen.queryByText("No history")).toBeNull();
  });

  it("says No history once loaded with none", () => {
    view(false);
    expect(screen.getByText("No history")).toBeInTheDocument();
  });
});

describe("ExerciseList, dragging to reorder", () => {
  // jsdom lays nothing out and dnd-kit moves by measured position.
  beforeEach(() => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      const i = [...document.querySelectorAll("[data-exercise-row]")].indexOf(this);
      const [top, height] = i < 0 ? [0, 1000] : [i * 50, 50];
      return { x: 0, y: top, top, left: 0, right: 320, bottom: top + height, width: 320, height, toJSON: () => ({}) } as DOMRect;
    });
  });
  afterEach(() => vi.restoreAllMocks());

  const three = [ex("Bench Press", 0), ex("Incline Press", 1), ex("Lateral Raise", 2)];
  const renderDrag = () => {
    const onReorder = vi.fn();
    render(
      <ExerciseList exercises={three} sets={[]} lastTimes={new Map()} editMode historyNames={[]}
        onOpen={vi.fn()} onDelete={vi.fn()} onReorder={onReorder} onRename={vi.fn()} onAdd={vi.fn()} />,
    );
    return onReorder;
  };

  // dnd-kit's keyboard drag (Space picks up, arrows move, Space drops).
  it("saves the new order once, on drop", async () => {
    const onReorder = renderDrag();
    screen.getByRole("button", { name: "Drag Bench Press" }).focus();
    await userEvent.keyboard("[Space]");
    await userEvent.keyboard("[ArrowDown]");
    await userEvent.keyboard("[Space]");
    expect(onReorder).toHaveBeenCalledTimes(1);
    expect(onReorder).toHaveBeenCalledWith(["e1", "e0", "e2"]);
  });

  // "Bench Press is over Bench Press" came in the same breath, and was all that was heard.
  it("says what was picked up, where it is, and when it is back", async () => {
    renderDrag();
    const said = (words: string) => waitFor(() => expect(screen.getByText(words)).toBeInTheDocument());
    screen.getByRole("button", { name: "Drag Bench Press" }).focus();
    await userEvent.keyboard("[Space]");
    await said("Picked up Bench Press.");
    await userEvent.keyboard("[ArrowDown]");
    await said("Bench Press is over Incline Press.");
    await userEvent.keyboard("[ArrowUp]");
    await said("Bench Press is back in its place.");
  });

  it("saves nothing when dropped where it started", async () => {
    const onReorder = renderDrag();
    screen.getByRole("button", { name: "Drag Incline Press" }).focus();
    await userEvent.keyboard("[Space]");
    await userEvent.keyboard("[Space]");
    expect(onReorder).not.toHaveBeenCalled();
  });

  it("drags only in edit mode", () => {
    render(
      <ExerciseList exercises={three} sets={[]} lastTimes={new Map()} editMode={false} historyNames={[]}
        onOpen={vi.fn()} onDelete={vi.fn()} onReorder={vi.fn()} onRename={vi.fn()} onAdd={vi.fn()} />,
    );
    expect(screen.queryByRole("button", { name: /^Drag / })).toBeNull();
  });
});

// A plain object looked these up and found its own, so the page went down with the day's list.
describe("ExerciseList, a lift with a name every object has", () => {
  it.each(["constructor", "__proto__", "toString"])("is a lift like any other when it is called %s", (name) => {
    const set: WorkoutSet = {
      id: "s1", user_id: "u1", session_id: "x", exercise_name: name, set_number: 1, weight_kg: 60, reps: 8,
      reps_left: null, reps_right: null, is_bodyweight: false,
    };
    const list = (sets: WorkoutSet[], last: WorkoutSet[]) => (
      <ExerciseList exercises={[ex(name)]} sets={sets} lastTimes={new Map(last.map((s) => [name, { date: "2026-12-20", sets: [s] }]))}
        editMode={false} historyNames={[]} onOpen={vi.fn()} onDelete={vi.fn()} onReorder={vi.fn()} onRename={vi.fn()} onAdd={vi.fn()} />
    );
    const { rerender } = render(list([], []));
    expect(screen.getByRole("button", { name: `${name}, No history` })).toHaveAttribute("aria-current", "step");
    rerender(list([], [set]));
    expect(screen.getByRole("button", { name: `${name}, last time 60 × 8` })).toBeInTheDocument();
    rerender(list([set], []));
    expect(screen.getByRole("button", { name: `${name}, done, 1 set, top 60 × 8` })).toBeInTheDocument();
  });
});

describe("ExerciseList, a row's top set", () => {
  const bw = (n: number, weight_kg: number, reps: number): WorkoutSet => ({
    id: `s${n}`, user_id: "u1", session_id: "x", exercise_name: "Pull Ups", set_number: n, weight_kg, reps,
    reps_left: null, reps_right: null, is_bodyweight: true,
  });
  const renderRow = (sets: WorkoutSet[]) =>
    render(
      <ExerciseList exercises={[ex("Pull Ups")]} sets={sets} lastTimes={new Map()} editMode={false} historyNames={[]}
        onOpen={vi.fn()} onDelete={vi.fn()} onReorder={vi.fn()} onRename={vi.fn()} onAdd={vi.fn()} />,
    );

  it("is the bodyweight set with the most added, then the most reps", () => {
    renderRow([bw(1, 0, 12), bw(2, 10, 5), bw(3, 10, 6)]);
    const row = screen.getByRole("button", { name: "Pull Ups, done, 3 sets, top BW+10 × 6" });
    expect(within(row).getByText("BW+10 × 6")).toBeInTheDocument();
    expect(within(row).getByText("3 sets")).toBeInTheDocument();
  });

  it("is the most reps when nothing was added", () => {
    renderRow([bw(1, 0, 9), bw(2, 0, 11)]);
    const row = screen.getByRole("button", { name: "Pull Ups, done, 2 sets, top BW × 11" });
    expect(within(row).getByText("BW × 11")).toBeInTheDocument();
    expect(within(row).getByText("2 sets")).toBeInTheDocument();
  });
});

describe("ExerciseList, edit mode under the finger", () => {
  let now = 0;
  beforeEach(() => {
    now = 0;
    vi.spyOn(performance, "now").mockImplementation(() => now);
  });
  afterEach(() => vi.restoreAllMocks());

  const three = [ex("Bench Press", 0), ex("Incline Press", 1), ex("Lateral Raise", 2)];
  const spies = () => ({ onAdd: vi.fn(), onDelete: vi.fn(), onReorder: vi.fn() });
  const list = (s: ReturnType<typeof spies>, exercises = three) => (
    <>
      <ExerciseList exercises={exercises} sets={[]} lastTimes={new Map()} editMode historyNames={HISTORY}
        onOpen={vi.fn()} onRename={vi.fn()} {...s} />
      <Announcer />
    </>
  );
  const said = (words: string) => waitFor(() => expect(document.querySelector("#announcer")).toHaveTextContent(words));
  const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));

  it("ignores a delete, a move or an add within 400 ms of an add", async () => {
    const s = spies();
    render(list(s));
    await userEvent.type(box(), "Cable Curl");
    await press("Add exercise");
    now = 399;
    await press("Delete Lateral Raise");
    await press("Move Lateral Raise up");
    await userEvent.type(box(), "Face Pull{Enter}");
    expect(s.onAdd.mock.calls).toEqual([["Cable Curl"]]);
    expect(s.onDelete).not.toHaveBeenCalled();
    expect(s.onReorder).not.toHaveBeenCalled();
    // The name ignored is still in the box.
    expect(box()).toHaveValue("Face Pull");
  });

  it("takes two deletes a second apart, and ignores one right after a delete", async () => {
    const s = spies();
    render(list(s));
    await press("Delete Bench Press");
    now = 150;
    await press("Delete Incline Press");
    now = 1150;
    await press("Delete Lateral Raise");
    expect(s.onDelete.mock.calls).toEqual([["e0"], ["e2"]]);
  });

  it("moves a row with its buttons, saving the whole order and saying where it went", async () => {
    const s = spies();
    const { rerender } = render(list(s));
    const down = screen.getByRole("button", { name: "Move Bench Press down" });
    await userEvent.click(down);
    expect(s.onReorder).toHaveBeenLastCalledWith(["e1", "e0", "e2"]);
    await said("Bench Press moved below Incline Press");

    rerender(list(s, [three[1]!, three[0]!, three[2]!]));
    // The same button, so the keyboard stays on it.
    expect(screen.getByRole("button", { name: "Move Bench Press down" })).toBe(down);
    now = 1000;
    await press("Move Lateral Raise up");
    expect(s.onReorder).toHaveBeenLastCalledWith(["e1", "e2", "e0"]);
    await said("Lateral Raise moved above Bench Press");
  });

  // aria-disabled rather than disabled: a browser drops the focus from a button that becomes disabled.
  it("has no way up from the top or down from the bottom, and keeps those buttons focusable", async () => {
    const s = spies();
    render(list(s));
    const dead = (name: string) => screen.getByRole("button", { name }).getAttribute("aria-disabled");
    expect(["Move Bench Press up", "Move Bench Press down", "Move Lateral Raise up", "Move Lateral Raise down"].map(dead)).toEqual([
      "true", "false", "false", "true",
    ]);
    for (const name of ["Move Bench Press up", "Move Lateral Raise down"]) {
      expect(screen.getByRole("button", { name })).toBeEnabled();
      await press(name);
    }
    expect(s.onReorder).not.toHaveBeenCalled();
    await press("Move Bench Press down");
    expect(s.onReorder).toHaveBeenCalledTimes(1);
  });
});

describe("ExerciseList, an add that fails", () => {
  const failing = () => {
    let fail = () => {};
    const onAdd = vi.fn(() => new Promise((_, reject) => (fail = () => reject(new Error("offline")))));
    render(
      <ExerciseList exercises={[ex("Lat Pulldown")]} sets={[]} lastTimes={new Map()} editMode historyNames={HISTORY}
        onOpen={vi.fn()} onDelete={vi.fn()} onReorder={vi.fn()} onRename={vi.fn()} onAdd={onAdd} />,
    );
    return () => act(async () => fail());
  };

  it("puts the typed name back", async () => {
    const fail = failing();
    await userEvent.type(box(), "Cable Curl{Enter}");
    expect(box()).toHaveValue("");
    await fail();
    expect(box()).toHaveValue("Cable Curl");
  });

  it("puts a tapped suggestion's name in the box", async () => {
    const fail = failing();
    await userEvent.type(box(), "t bar");
    await userEvent.click(within(suggestions()!).getByRole("button", { name: "T Bar Row" }));
    await fail();
    expect(box()).toHaveValue("T Bar Row");
  });

  it("leaves what has been typed since", async () => {
    const fail = failing();
    await userEvent.type(box(), "Cable Curl{Enter}");
    await userEvent.type(box(), "Face");
    await fail();
    expect(box()).toHaveValue("Face");
  });
});
