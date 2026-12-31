import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { DEFAULT_SPLIT, type Goal } from "@dashboard/shared";
import { Announcer } from "../src/components/ui/Announcer";
import { useExercises } from "../src/hooks/useExercises";
import { useGoals } from "../src/hooks/useGoals";
import { useHabits } from "../src/hooks/useHabits";
import { useSplit } from "../src/hooks/useSplit";
import { useTargets } from "../src/hooks/useTargets";
import { createQueryClient } from "../src/lib/queryClient";
import * as apiModule from "../src/lib/api";
import { ApiError } from "../src/lib/api";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }),
}));

const HABIT = { id: "h1", user_id: "u1", name: "Skincare", emoji: null, per_week: null, sort_order: 1, created_at: "", streak: 0, recent: [] };
const goal = (exercise_name: string | null): Goal => ({
  id: "g1", user_id: "u1", kind: exercise_name ? "lift" : "weight", exercise_name, target_kg: 75, start_kg: 70, created_at: "",
});

function mockApi(refuses = false) {
  vi.spyOn(apiModule, "api").mockImplementation(async (path: string, init?: RequestInit) => {
    if (init?.method && refuses) throw new ApiError(500, "boom");
    if (init?.method) return {} as never;
    if (path.startsWith("/api/habits")) return [HABIT] as never;
    if (path === "/api/split") return DEFAULT_SPLIT as never;
    return [] as never;
  });
}

/** Each write, as the page that has it would make it. */
function Page({ press }: { press: string }) {
  const { addExercise, renameExercise } = useExercises(1);
  const { setWeight, addLift, remove } = useGoals();
  const habits = useHabits();
  const { saveSplit } = useSplit();
  const { addTarget } = useTargets();
  const does: Record<string, () => void> = {
    "a lift added": () => addExercise.mutate("Cable Curl"),
    "a lift renamed": () => renameExercise.mutate({ oldName: "Lat Pulldown", newName: "Lat Pull Down" }),
    "the split": () => saveSplit.mutate(DEFAULT_SPLIT),
    "the targets": () => addTarget.mutate({ effective_from: "2026-09-23", goal_mode: "cut", calories: 2300, protein_g: 180, fat_g: 93, carbs_g: 210 }),
    "a target weight": () => setWeight.mutate(75),
    "a lift goal": () => addLift.mutate({ exercise_name: "Row", target_kg: 80 }),
    "a lift goal removed": () => remove.mutate(goal("Row")),
    "the weight goal removed": () => remove.mutate(goal(null)),
    "a habit added": () => habits.add.mutate({ name: "Read", emoji: null, per_week: null }),
    "a habit changed": () => habits.update.mutate({ id: "h1", name: "Skin care" }),
    "a habit deleted": () => habits.remove.mutate("h1"),
  };
  return habits.isPending ? null : <button onClick={does[press]}>Go</button>;
}

async function make(press: string) {
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Page press={press} />
      <Announcer />
    </QueryClientProvider>,
  );
  await userEvent.click(await screen.findByRole("button", { name: "Go" }));
}
const said = () => document.querySelector("#announcer");

afterEach(() => vi.restoreAllMocks());

// Each of these shows only as a row that comes, goes or changes, or a sheet that shuts.
describe("what a write says once it has landed", () => {
  it.each([
    ["a lift added", "Cable Curl added"],
    ["a lift renamed", "Renamed to Lat Pull Down"],
    ["the split", "Split saved"],
    ["the targets", "Targets saved"],
    ["a target weight", "Target weight 75 kg"],
    ["a lift goal", "Row goal added"],
    ["a lift goal removed", "Row goal removed"],
    ["the weight goal removed", "Weight goal removed"],
    ["a habit added", "Read added"],
    ["a habit changed", "Saved"],
    ["a habit deleted", "Skincare deleted"],
  ])("%s: %s", async (press, words) => {
    mockApi();
    await make(press);
    await waitFor(() => expect(said()).toHaveTextContent(words));
  });

  // The toast says it didn't save.
  it.each(["a lift added", "the split", "a target weight", "a habit deleted"])("%s: nothing when it fails", async (press) => {
    mockApi(true);
    const { toast } = await import("sonner");
    await make(press);
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    await new Promise((done) => setTimeout(done, 80));
    expect(said()).toBeEmptyDOMElement();
    vi.mocked(toast.error).mockClear();
  });
});
