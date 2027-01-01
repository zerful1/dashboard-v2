import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster, toast } from "sonner";
import type { ReactNode } from "react";
import type { BodyWeightEntry, CardioEntry, Exercise, FoodLogEntry, Goal, WorkoutSession, WorkoutSet } from "@dashboard/shared";
import { Announcer } from "../src/components/ui/Announcer";
import { useCardio } from "../src/hooks/useCardio";
import { useDiary } from "../src/hooks/useDiary";
import { useExercises } from "../src/hooks/useExercises";
import { useGoals } from "../src/hooks/useGoals";
import { useWeights } from "../src/hooks/useWeights";
import { useWorkoutDay } from "../src/hooks/useWorkoutDay";
import { dismissUndos } from "../src/lib/undoToast";
import { createQueryClient } from "../src/lib/queryClient";
import * as apiModule from "../src/lib/api";
import { ApiError } from "../src/lib/api";

vi.mock("@/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }),
}));

const DATE = "2026-03-16";
const SESSION: WorkoutSession = {
  id: "ws1", user_id: "u1", date: DATE, day_type: 1, day_name: "Upper A", notes: null, created_at: "2026-03-16T18:30:00.000Z",
};
const SET: WorkoutSet = {
  id: "s2", user_id: "u1", session_id: "ws1", exercise_name: "Bench Press", set_number: 2, weight_kg: 62.5, reps: 7,
  reps_left: 7, reps_right: 9, is_bodyweight: false,
};
const CARDIO: CardioEntry = {
  id: "c1", user_id: "u1", session_id: "ws1", exercise: "Treadmill", distance_miles: 3.1, duration_minutes: 28, speed: 6.5,
  incline: 1.5, calories_burned: 310, created_at: "2026-03-16T19:00:00.000Z",
};
const EXERCISE: Exercise = { id: "e2", user_id: "u1", day_type: 1, exercise_name: "Squat", sort_order: 2 };
const WEIGHT: BodyWeightEntry = {
  id: "w1", user_id: "u1", date: DATE, weight_kg: 80.4, notes: "after a run", created_at: "2026-03-16T07:10:00.000Z",
};
const FOOD: FoodLogEntry = {
  id: "f1", user_id: "u1", date: DATE, logged_at: "2026-03-16T07:45:00.000Z", food_item_id: "item-1", name: "Oats", quantity: 80,
  unit: "g", calories: 304.4, protein_g: 10.4, fat_g: 5.6, carbs_g: 52, fibre_g: 7.2, sugar_g: null, sat_fat_g: 0.96, salt_g: 0.016,
};
const GOAL: Goal = {
  id: "g1", user_id: "u1", kind: "lift", exercise_name: "Bench Press", target_kg: 95, start_kg: 82.5, created_at: "2026-02-01T09:00:00.000Z",
};
const LATER: FoodLogEntry = { ...FOOD, id: "f2", name: "Banana", logged_at: "2026-03-16T10:00:00.000Z" };
const SNAPSHOT = { date: DATE, day_type: 1, day_name: "Upper A", created_at: SESSION.created_at };

/** By method and path, longest first. Deleting the last set or cardio takes the session away, as the server does. */
function mockApi(over: { undo?: () => unknown; remove?: () => unknown } = {}) {
  let deleted = false;
  const calls: { key: string; body?: unknown }[] = [];
  const routes: [string, () => unknown][] = [
    ["DELETE ", () => {
      const r = over.remove?.();
      deleted = true;
      return r;
    }],
    ["POST ", () => (over.undo ? over.undo() : {})],
    ["GET /api/workouts/session?", () => (deleted ? null : { ...SESSION, sets: [SET], cardio: [CARDIO] })],
    ["GET /api/exercises?", () => (deleted ? [] : [EXERCISE])],
    ["GET /api/weight", () => (deleted ? [] : [WEIGHT])],
    ["GET /api/goals", () => (deleted ? [] : [GOAL])],
    ["GET /api/nutrition/diary?", () => (deleted ? [LATER] : [FOOD, LATER])],
  ];
  vi.spyOn(apiModule, "api").mockImplementation(async (path: string, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${path}`;
    calls.push({ key, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const hit = routes.find(([p]) => key.startsWith(p));
    if (!hit) throw new Error(`unexpected ${key}`);
    return (await hit[1]()) as never;
  });
  return { calls, posts: () => calls.filter((c) => c.key.startsWith("POST ")) };
}

function Row({ name, ready, remove }: { name: string; ready: boolean; remove: () => void }) {
  return ready ? <button onClick={remove}>bin {name}</button> : null;
}
function SetRow() {
  const { sets, deleteSet } = useWorkoutDay(1, DATE);
  return <Row name="set" ready={sets.length > 0} remove={() => deleteSet.mutate("s2")} />;
}
function CardioRow() {
  const { entries, deleteCardio } = useCardio(1, DATE);
  return <Row name="cardio" ready={entries.length > 0} remove={() => deleteCardio.mutate("c1")} />;
}
function ExerciseBin() {
  const { exercises, deleteExercise } = useExercises(1);
  return <Row name="exercise" ready={exercises.length > 0} remove={() => deleteExercise.mutate("e2")} />;
}
function WeightRow() {
  const { entries, deleteWeight } = useWeights();
  return <Row name="weight" ready={entries.length > 0} remove={() => deleteWeight.mutate("w1")} />;
}
function GoalRow() {
  const { goals, remove } = useGoals();
  return <Row name="goal" ready={goals.length > 0} remove={() => remove.mutate(GOAL)} />;
}
function FoodRow() {
  const { entries, removeEntry } = useDiary(DATE);
  return (
    <>
      <p data-testid="diary">{entries.map((e) => e.name).join(", ")}</p>
      <Row name="food" ready={entries.some((e) => e.id === "f1")} remove={() => removeEntry.mutate("f1")} />
    </>
  );
}

function renderWith(ui: ReactNode) {
  const qc = createQueryClient();
  const d = qc.getDefaultOptions();
  qc.setDefaultOptions({ ...d, queries: { ...d.queries, retry: false } });
  const page = (inside: ReactNode) => (
    <QueryClientProvider client={qc}>
      {inside}
      <Toaster />
      <Announcer />
    </QueryClientProvider>
  );
  const { rerender } = render(page(ui));
  return { leave: () => rerender(page(null)) };
}

beforeEach(() => {
  // sonner measures and captures the pointer; jsdom has neither.
  Element.prototype.setPointerCapture ??= () => {};
  window.matchMedia ??= (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never;
});
afterEach(() => {
  act(() => void toast.dismiss());
  vi.restoreAllMocks();
});

describe("Undo after a delete", () => {
  it.each([
    ["set", <SetRow key="s" />, "Set 2 deleted", "POST /api/workouts/sets/undo-delete", {
      session: SNAPSHOT, exercise_name: "Bench Press", set_number: 2, weight_kg: 62.5, reps: 7, reps_left: 7, reps_right: 9, is_bodyweight: false,
    }],
    ["cardio", <CardioRow key="c" />, "Treadmill deleted", "POST /api/cardio/undo-delete", {
      session: SNAPSHOT, id: "c1", exercise: "Treadmill", distance_miles: 3.1, duration_minutes: 28, speed: 6.5, incline: 1.5,
      calories_burned: 310, created_at: CARDIO.created_at,
    }],
    ["exercise", <ExerciseBin key="e" />, "Squat deleted", "POST /api/exercises/undo-delete", {
      day_type: 1, exercise_name: "Squat", sort_order: 2,
    }],
    ["weight", <WeightRow key="w" />, "Weigh-in deleted", "POST /api/weight/undo-delete", {
      date: DATE, weight_kg: 80.4, notes: "after a run", created_at: WEIGHT.created_at,
    }],
    ["goal", <GoalRow key="g" />, "Bench Press goal removed", "POST /api/goals/undo-delete", {
      kind: "lift", exercise_name: "Bench Press", target_kg: 95, start_kg: 82.5, created_at: GOAL.created_at,
    }],
    ["food", <FoodRow key="f" />, "Oats deleted", "POST /api/nutrition/diary", {
      id: "f1", date: DATE, logged_at: FOOD.logged_at, food_item_id: "item-1", name: "Oats", quantity: 80, unit: "g", calories: 304.4,
      protein_g: 10.4, fat_g: 5.6, carbs_g: 52, fibre_g: 7.2, sugar_g: null, sat_fat_g: 0.96, salt_g: 0.016,
    }],
  ])("deletes a %s at once, and writes it back whole on Undo", async (name, ui, says, path, body) => {
    const { calls, posts } = mockApi();
    renderWith(ui);
    await userEvent.click(await screen.findByText(`bin ${name}`));
    expect(await screen.findByText(says)).toBeInTheDocument();
    // Already deleted, not waiting for the toast to pass.
    expect(calls.some((c) => c.key.startsWith("DELETE "))).toBe(true);
    expect(posts()).toEqual([]);

    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(posts()).toEqual([{ key: path, body }]));
    // The row coming back is only seen, so it is said.
    await waitFor(() => expect(document.querySelector("#announcer")).toHaveTextContent(says.replace(/deleted|removed/, "restored")));
  });

  it("offers nothing when the delete failed", async () => {
    mockApi({ remove: () => { throw new ApiError(500, "Could not delete"); } });
    renderWith(<SetRow />);
    await userEvent.click(await screen.findByText("bin set"));
    expect(await screen.findByText("Something went wrong — not saved")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it("says why when the server refuses, as when the slot is taken", async () => {
    mockApi({ undo: () => { throw new ApiError(409, "That day has a new weigh-in, so the old one stays deleted"); } });
    renderWith(<WeightRow />);
    await userEvent.click(await screen.findByText("bin weight"));
    await userEvent.click(await screen.findByRole("button", { name: "Undo" }));
    expect(await screen.findByText("That day has a new weigh-in, so the old one stays deleted")).toBeInTheDocument();
    await new Promise((done) => setTimeout(done, 80));
    expect(document.querySelector("#announcer")).toBeEmptyDOMElement();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  // The toast went when it was pressed, and what it would have brought back went with it.
  it("can be tried again when it failed, until it has worked", async () => {
    let fails = 1;
    const { posts } = mockApi({ undo: () => { if (fails-- > 0) throw new TypeError("Failed to fetch"); return {}; } });
    renderWith(<WeightRow />);
    await userEvent.click(await screen.findByText("bin weight"));
    await userEvent.click(await screen.findByRole("button", { name: "Undo" }));
    expect(await screen.findByText("Weigh-in not restored")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(document.querySelector("#announcer")).toHaveTextContent("Weigh-in restored"));
    const [first, second] = posts();
    expect(second).toEqual(first);
  });

  it("isn't offered again to whoever signs in next", async () => {
    let answer = () => {};
    mockApi({ undo: () => new Promise((_, no) => (answer = () => no(new TypeError("Failed to fetch")))) });
    renderWith(<WeightRow />);
    await userEvent.click(await screen.findByText("bin weight"));
    await userEvent.click(await screen.findByRole("button", { name: "Undo" }));
    act(() => dismissUndos());
    await act(async () => answer());
    expect(await screen.findByText("No answer from the server — may not have saved")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("puts food back in its place in the day at once, and takes it out again if that fails", async () => {
    let fail!: () => void;
    mockApi({ undo: () => new Promise((_, reject) => { fail = () => reject(new ApiError(500, "boom")); }) });
    renderWith(<FoodRow />);
    await userEvent.click(await screen.findByText("bin food"));
    const undo = await screen.findByRole("button", { name: "Undo" });
    expect(screen.getByTestId("diary")).toHaveTextContent(/^Banana$/);
    await userEvent.click(undo);
    await waitFor(() => expect(screen.getByTestId("diary")).toHaveTextContent(/^Oats, Banana$/));
    await act(async () => fail());
    await waitFor(() => expect(screen.getByTestId("diary")).toHaveTextContent(/^Banana$/));
    expect(await screen.findByText("Something went wrong — not saved")).toBeInTheDocument();
  });

  it("still works after leaving the page", async () => {
    const { posts } = mockApi();
    const { leave } = renderWith(<WeightRow />);
    await userEvent.click(await screen.findByText("bin weight"));
    const undo = await screen.findByRole("button", { name: "Undo" });
    leave();
    await userEvent.click(undo);
    await waitFor(() => expect(posts()).toHaveLength(1));
  });

  it("writes back once, however many times Undo is tapped as the toast fades", async () => {
    const { posts } = mockApi();
    renderWith(<FoodRow />);
    await userEvent.click(await screen.findByText("bin food"));
    const undo = await screen.findByRole("button", { name: "Undo" });
    fireEvent.click(undo);
    fireEvent.click(undo);
    await waitFor(() => expect(posts().length).toBeGreaterThan(0));
    await act(async () => {});
    expect(posts()).toHaveLength(1);
  });

  // The next account would get this one's data.
  it("goes when the user changes", async () => {
    mockApi();
    renderWith(<WeightRow />);
    await userEvent.click(await screen.findByText("bin weight"));
    await screen.findByRole("button", { name: "Undo" });
    act(() => dismissUndos());
    await waitFor(() => expect(screen.queryByRole("button", { name: "Undo" })).toBeNull());
  });

  it("is an outline, not a second white action, as tall as a thumb needs and square like every other button", async () => {
    mockApi();
    renderWith(<WeightRow />);
    await userEvent.click(await screen.findByText("bin weight"));
    expect(await screen.findByRole("button", { name: "Undo" })).toHaveStyle({ background: "transparent", height: "44px", borderRadius: "0" });
  });
});
