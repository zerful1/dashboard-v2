import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { DndContext } from "@dnd-kit/core";
import { SortableContext } from "@dnd-kit/sortable";
import type { CardioEntry, Exercise, WorkoutSet } from "@dashboard/shared";
import { CardioSection } from "../src/features/gym/CardioSection";
import { ExerciseRow } from "../src/features/gym/ExerciseRow";
import { ExerciseSheet } from "../src/features/gym/ExerciseSheet";
import { createQueryClient } from "../src/lib/queryClient";
import * as apiModule from "../src/lib/api";

vi.mock("@/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }),
}));
afterEach(() => vi.restoreAllMocks());

const exercise: Exercise = { id: "e1", user_id: "u1", day_type: 1, exercise_name: "Squat", sort_order: 1 };
const set: WorkoutSet = {
  id: "s1", user_id: "u1", session_id: "ws1", exercise_name: "Squat", set_number: 1, weight_kg: 100, reps: 5,
  reps_left: null, reps_right: null, is_bodyweight: false,
};
const cardio: CardioEntry = {
  id: "c1", user_id: "u1", session_id: "ws1", exercise: "Treadmill", distance_miles: 3, duration_minutes: 30,
  speed: null, incline: null, calories_burned: null, created_at: null,
};
const noop = () => {};
const saved = async () => {};

/** They were about 21px, and jsdom has no layout, so the size is read off the class: 11 is 44px. */
describe("Gym's delete buttons are at least 44px", () => {
  it.each([
    ["Delete set 1", ["size-11"], <ExerciseSheet key="s" exercise={exercise} todaySets={[set]} last={null} onClose={noop} onLogSet={saved} onDeleteSet={noop} />],
    ["Delete Treadmill", ["h-11", "w-11"], <CardioSection key="c" date="2026-08-16" dayType={1} />],
    ["Delete Squat", ["h-11", "w-11"], (
      <DndContext key="e"><SortableContext items={["e1"]}>
        <ExerciseRow exercise={exercise} lastSets={[]} todaySets={[]} editMode onOpen={noop} onDelete={noop} onRename={noop} first last={false} onMove={noop} />
      </SortableContext></DndContext>
    )],
  ] as const)("%s", async (name, size, ui) => {
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
      if (path.startsWith("/api/workouts/session?")) return { id: "ws1", sets: [], cardio: [cardio] } as never;
      if (path.startsWith("/api/workouts/coaching")) return null as never;
      throw new Error(`unexpected ${path}`);
    });
    render(<QueryClientProvider client={createQueryClient()}>{ui}</QueryClientProvider>);
    expect(await screen.findByRole("button", { name })).toHaveClass(...size);
  });
});
