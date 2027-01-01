import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import type { ExerciseNote } from "@dashboard/shared";
import { toast } from "sonner";
import { ExerciseSheet } from "../src/features/gym/ExerciseSheet";
import { createQueryClient } from "../src/lib/queryClient";
import * as apiModule from "../src/lib/api";
import { ApiError } from "../src/lib/api";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/auth/AuthProvider", () => ({ useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }) }));

const SEAT = { exercise_name: "Hack Squat", note: "Seat 4, pin 7" };

/** By path. Notes are kept, so a save shows in the refetch. `down` is asked each time. */
function mockApi({ start = [SEAT], down = () => false, refuse = false }: { start?: ExerciseNote[]; down?: () => boolean; refuse?: boolean } = {}) {
  let notes = start;
  const saved: ExerciseNote[] = [];
  vi.spyOn(apiModule, "api").mockImplementation(async (path: string, init?: RequestInit) => {
    if (path.startsWith("/api/workouts/coaching")) return null as never;
    if (!path.startsWith("/api/exercises/notes")) throw new Error(`unmocked path: ${path}`);
    if (down()) throw new ApiError(400, "down");
    if (init?.method !== "PUT") return notes as never;
    if (refuse) throw new ApiError(400, "No");
    const n = JSON.parse(String(init.body)) as ExerciseNote;
    saved.push(n);
    notes = [...notes.filter((o) => o.exercise_name !== n.exercise_name), ...(n.note ? [n] : [])];
    return undefined as never;
  });
  return saved;
}

function show(name = "Hack Squat") {
  const qc = createQueryClient();
  const onClose = vi.fn();
  const ui = (n: string) => (
    <QueryClientProvider client={qc}>
      <ExerciseSheet exercise={{ id: n, user_id: "u1", day_type: 1, exercise_name: n, sort_order: 1 }} todaySets={[]} last={null} onClose={onClose} onLogSet={vi.fn()} onDeleteSet={vi.fn()} />
    </QueryClientProvider>
  );
  const { rerender } = render(ui(name));
  return { onClose, go: (n: string) => rerender(ui(n)) };
}
const line = (name: RegExp) => screen.findByRole("button", { name });

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("machine note", () => {
  it("shows under the exercise, and is changed with Enter", async () => {
    const saved = mockApi();
    show();
    await userEvent.click(await line(/Seat 4, pin 7/));
    const field = screen.getByLabelText("Machine note");
    expect(field).toHaveFocus();
    expect(field).toHaveValue("Seat 4, pin 7");
    await userEvent.type(field, ", feet high{Enter}");
    const now = await line(/Seat 4, pin 7, feet high/);
    expect(saved).toEqual([{ exercise_name: "Hack Squat", note: "Seat 4, pin 7, feet high" }]);
    // The keyboard carries on from where it was.
    expect(now).toHaveFocus();
  });

  it("offers to add one where there is none, and clearing it goes back to that", async () => {
    const saved = mockApi({ start: [] });
    show();
    await userEvent.click(await line(/Add a machine note/));
    await userEvent.type(screen.getByLabelText("Machine note"), "Seat 2");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await userEvent.click(await line(/Seat 2/));
    await userEvent.clear(screen.getByLabelText("Machine note"));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await line(/Add a machine note/)).toBeInTheDocument();
    expect(saved.map((n) => n.note)).toEqual(["Seat 2", ""]);
  });

  it("belongs to its exercise: the next one shows its own, and a half-written one doesn't follow", async () => {
    mockApi();
    const { go } = show();
    await userEvent.click(await line(/Seat 4/));
    await userEvent.type(screen.getByLabelText("Machine note"), "!!");
    go("Leg Curl");
    expect(await line(/Add a machine note/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Machine note")).not.toBeInTheDocument();
  });

  // Close and Next threw away a note that was never saved, without a word.
  it("is saved on going to the next exercise with the field still open", async () => {
    const saved = mockApi();
    const { go } = show();
    await userEvent.click(await line(/Seat 4/));
    await userEvent.type(screen.getByLabelText("Machine note"), "{End}, wide");
    go("Leg Curl");
    await waitFor(() => expect(saved).toEqual([{ exercise_name: "Hack Squat", note: "Seat 4, pin 7, wide" }]));
    go("Hack Squat");
    expect(await line(/Seat 4, pin 7, wide/)).toBeInTheDocument();
  });

  it("is let be on leaving it unchanged or emptied: only Save takes a note away", async () => {
    const saved = mockApi();
    const { go } = show();
    await userEvent.click(await line(/Seat 4/));
    go("Leg Curl");
    go("Hack Squat");
    await userEvent.click(await line(/Seat 4/));
    await userEvent.clear(screen.getByLabelText("Machine note"));
    go("Leg Curl");
    await line(/Add a machine note/);
    expect(saved).toEqual([]);
  });

  it("Escape leaves the field without saving or closing the sheet", async () => {
    const saved = mockApi();
    const { onClose } = show();
    await userEvent.click(await line(/Seat 4/));
    await userEvent.type(screen.getByLabelText("Machine note"), "!!{Escape}");
    expect(await line(/Seat 4, pin 7$/)).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(saved).toEqual([]);
  });

  it("keeps what was typed when the save fails, and says so, and tries once more on leaving it", async () => {
    mockApi({ refuse: true });
    const { go } = show();
    await userEvent.click(await line(/Seat 4/));
    await userEvent.type(screen.getByLabelText("Machine note"), ", wide{Enter}");
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    expect(screen.getByLabelText("Machine note")).toHaveValue("Seat 4, pin 7, wide");
    go("Leg Curl");
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(2));
  });

  it("never offers to add one over notes that didn't load, but says so and tries again", async () => {
    let down = true;
    mockApi({ down: () => down });
    show();
    const failed = await screen.findByRole("button", { name: "Couldn't load your note. Retry" }, { timeout: 4000 });
    expect(screen.queryByRole("button", { name: /machine note/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Add set/ })).toBeInTheDocument();
    // Said once, in the note's place.
    expect(toast.error).not.toHaveBeenCalled();
    down = false;
    await userEvent.click(failed);
    expect(await line(/Seat 4, pin 7/)).toBeInTheDocument();
  });
});
