import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { shiftISO, toLocalISO, type Exercise, type HabitSummary } from "@dashboard/shared";
import { ExerciseRow } from "../src/features/gym/ExerciseRow";
import { HabitRow } from "../src/features/habits/HabitRow";
import { WeekLine } from "../src/features/home/WeekLine";
import { TodayHabitsCard } from "../src/features/habits/TodayHabitsCard";
import { PeriodList } from "../src/features/weight/PeriodList";
import { createQueryClient } from "../src/lib/queryClient";
import * as apiModule from "../src/lib/api";

vi.mock("@/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }),
}));

afterEach(() => vi.restoreAllMocks());

const today = toLocalISO();
const habit: HabitSummary = {
  id: "h1", user_id: "u1", name: "Skincare", emoji: null, per_week: null, sort_order: 1, created_at: "", created: "", streak: 0, recent: [],
};

/** The resting "not done" mark must be findable on black, outdoors. Habits and the week line use `muted`; the gym set keeps `dim`. */
describe("unticked done marks", () => {
  it("rings an unticked gym set in dim", () => {
    const exercise: Exercise = { id: "e1", user_id: "u1", day_type: 1, exercise_name: "Squat", sort_order: 1 };
    const { container } = render(
      <ExerciseRow exercise={exercise} lastSets={[]} todaySets={[]} editMode={false}
        onOpen={() => {}} onDelete={() => {}} onRename={() => {}} first last onMove={() => {}} />,
    );
    expect(container.querySelector('[data-part="mark"]')).toHaveClass("border-dim");
  });

  it("rings an unticked day on the habit road in muted, and today's in white", () => {
    const { container } = render(
      <div role="list">
        <HabitRow habit={habit} days={[shiftISO(today, -1), today]} today={today} locked={false} onToggle={() => {}} onOpen={() => {}} />
      </div>,
    );
    const [before, now] = container.querySelectorAll('[data-part="mark"]');
    expect(before).toHaveClass("border-muted");
    expect(before).not.toHaveClass("border-dim", "bg-accent");
    expect(now).toHaveClass("border-accent");
    expect(now).not.toHaveClass("bg-accent");
    // A faint tick in the ring looked half done.
    expect(container.querySelector('[data-part="mark"] svg')).toBeNull();
  });

  // A planned day not yet logged is an empty ring; a rest day is a dash with no ring to read as missed.
  it("rings an unlogged planned day in muted, on Home's week line", () => {
    const planned = [true, true, true, true, true, true, true];
    const { container } = render(
      <WeekLine today={today} week={{ logged: 0, target: 4, days: [false, false, false, false, false, false, false], planned }} />,
    );
    const first = container.querySelector('[data-part="mark"]');
    expect(first).toHaveClass("border-muted");
    expect(first).not.toHaveClass("border-dim");
  });

  it("rings an unticked habit on Home in muted, and leaves it empty", async () => {
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
      if (path.startsWith("/api/habits")) return [habit] as never;
      throw new Error(`unexpected ${path}`);
    });
    render(
      <QueryClientProvider client={createQueryClient()}>
        <MemoryRouter><TodayHabitsCard /></MemoryRouter>
      </QueryClientProvider>,
    );
    const button = await screen.findByRole("button", { name: "Skincare" });
    expect(button.querySelector('[data-part="mark"]')).toHaveClass("border-muted");
    expect(button.querySelector('[data-part="mark"]')).not.toHaveClass("border-dim");
    // A faint tick in the ring looked half done.
    expect(button.querySelector("svg")).toBeNull();
  });

  it("rings an unweighed day in dim, on Weight's weeks", () => {
    const { container } = render(
      <PeriodList
        rows={[{ kind: "period", start: "2026-10-05", end: "2026-10-11", current: false, average: 82, change: null, weighIns: 1,
          days: ["weighed", "missed", "missed", "missed", "missed", "missed", "missed"] }]}
        kind="week" entries={[]} goalKg={null} today="2026-10-14" open={null} onToggle={() => {}} onSelect={() => {}}
      />,
    );
    expect(container.querySelectorAll('[data-part="mark"]')[1]).toHaveClass("border-dim");
  });
});
