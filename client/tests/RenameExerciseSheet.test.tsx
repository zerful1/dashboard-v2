import { describe, it, expect, vi, afterEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { EXERCISE_NAME_MAX } from "@dashboard/shared";
import { RenameExerciseSheet } from "../src/features/gym/RenameExerciseSheet";
import * as apiModule from "../src/lib/api";
import { pressEnter } from "./pressEnter";

vi.mock("@/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }),
}));

const NAMES = [
  { exercise_name: "Bench", day_type: 1 },
  { exercise_name: "Squat", day_type: 1 },
  { exercise_name: "Bench Press", day_type: 2 },
];

const SPLIT = {
  days: [{ day_type: 1, label: "Push" }, { day_type: 2, label: "Pull" }],
  week: [1, 2, "rest", "rest", "rest", "rest", "rest"],
};

/** By path, per the house rule. */
function renderSheet(names = NAMES, history: string[] = []) {
  vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
    if (path === "/api/exercises/names") return names;
    if (path === "/api/workouts/exercise-names") return history;
    if (path === "/api/split") return SPLIT;
    throw new Error(`unexpected ${path}`);
  });
  return show();
}

function show() {
  const onRename = vi.fn();
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <RenameExerciseSheet
        oldName="Bench"
        dayType={1}
        onClose={vi.fn()}
        onRename={onRename}
        isPending={false}
      />
    </QueryClientProvider>,
  );
  return { onRename };
}

afterEach(() => vi.restoreAllMocks());

// findByLabelText takes an EXACT string, not /name/i.
describe("RenameExerciseSheet", () => {
  it("blocks a name already used on the same day", async () => {
    renderSheet();
    const input = await screen.findByLabelText("Name");

    await userEvent.clear(input);
    await userEvent.type(input, "Squat");

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("already uses that name"),
    );
    expect(screen.getByRole("button", { name: /^rename$/i })).toBeDisabled();
  });

  it("warns before merging with a name from another day", async () => {
    renderSheet();
    const input = await screen.findByLabelText("Name");

    await userEvent.clear(input);
    await userEvent.type(input, "Bench Press");

    expect(await screen.findByText(/will merge with/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^rename$/i })).toBeEnabled();
  });

  it("submits the existing casing when merging", async () => {
    const { onRename } = renderSheet();
    const input = await screen.findByLabelText("Name");

    await userEvent.clear(input);
    await userEvent.type(input, "bench press");
    await waitFor(() => expect(screen.getByText(/will merge with/i)).toBeInTheDocument());
    await userEvent.click(screen.getByRole("button", { name: /^rename$/i }));

    // Not "bench press", or the merge creates a case-variant split rather than joining the two exercises.
    expect(onRename).toHaveBeenCalledWith("Bench Press");
  });

  it("submits the existing casing when merging via Enter, too", async () => {
    // The keyboard path is a second call site for the same decision.
    const { onRename } = renderSheet();
    const input = await screen.findByLabelText("Name");

    await userEvent.clear(input);
    await userEvent.type(input, "bench press");
    await waitFor(() => expect(screen.getByText(/will merge with/i)).toBeInTheDocument());
    pressEnter();

    expect(onRename).toHaveBeenCalledExactlyOnceWith("Bench Press");
  });

  // The sheet closed as the key went down, and the rest of the same press opened it again from the button behind it.
  it("leaves the pressing of Enter to the form", async () => {
    const { onRename } = renderSheet();
    const input = await screen.findByLabelText("Name");
    await userEvent.clear(input);
    await userEvent.type(input, "Barbell Bench");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onRename).not.toHaveBeenCalled();
    pressEnter();
    expect(onRename).toHaveBeenCalledWith("Barbell Bench");
  });

  it("does nothing on Enter with a name it can't take", async () => {
    const { onRename } = renderSheet();
    const input = await screen.findByLabelText<HTMLInputElement>("Name");
    await userEvent.clear(input);
    await userEvent.type(input, "Squat");
    fireEvent.submit(input.form!);
    expect(onRename).not.toHaveBeenCalled();
  });

  it("takes a name no longer than can be saved", async () => {
    renderSheet();
    expect(await screen.findByLabelText("Name")).toHaveAttribute("maxlength", String(EXERCISE_NAME_MAX));
  });

  it("disables rename when the name is unchanged", async () => {
    renderSheet();
    await screen.findByLabelText("Name");
    expect(screen.getByRole("button", { name: /^rename$/i })).toBeDisabled();
  });

  it("allows an ordinary rename", async () => {
    const { onRename } = renderSheet();
    const input = await screen.findByLabelText("Name");

    await userEvent.clear(input);
    await userEvent.type(input, "Barbell Bench");
    await userEvent.click(screen.getByRole("button", { name: /^rename$/i }));

    expect(onRename).toHaveBeenCalledWith("Barbell Bench");
  });
});

// A merge can't be undone, and only the other names can show that one is coming.
describe("RenameExerciseSheet before the other names are in", () => {
  it("waits for them", async () => {
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => (path === "/api/split" ? SPLIT : new Promise(() => {})) as never);
    show();
    const input = await screen.findByLabelText("Name");
    await userEvent.clear(input);
    await userEvent.type(input, "Bench Press");
    expect(screen.getByRole("button", { name: /^rename$/i })).toBeDisabled();
  });

  it("says when they couldn't be loaded, and warns once they are", async () => {
    let down = true;
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
      if (path === "/api/split") return SPLIT;
      if (down) throw new Error("down");
      return path === "/api/exercises/names" ? NAMES : [];
    });
    show();
    const input = await screen.findByLabelText("Name");
    await userEvent.clear(input);
    await userEvent.type(input, "Bench Press");
    expect(await screen.findByText("Couldn't load your other lifts")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^rename$/i })).toBeDisabled();
    down = false;
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText(/will merge with/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^rename$/i })).toBeEnabled();
  });
});

describe("RenameExerciseSheet against other days and history", () => {
  it("names the other day that would end up listing the exercise twice", async () => {
    renderSheet([
      { exercise_name: "Bench", day_type: 1 },
      { exercise_name: "Bench", day_type: 2 },
      { exercise_name: "Dips", day_type: 2 },
    ]);
    const input = await screen.findByLabelText("Name");
    await userEvent.clear(input);
    await userEvent.type(input, "Dips");

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Pull already has an exercise with that name"),
    );
    expect(screen.getByRole("button", { name: /^rename$/i })).toBeDisabled();
  });

  it("warns, and takes its spelling, for a name only logged sets hold", async () => {
    const { onRename } = renderSheet(NAMES, ["Bench", "Floor Press"]);
    const input = await screen.findByLabelText("Name");
    await userEvent.clear(input);
    await userEvent.type(input, "floor press");

    expect(await screen.findByText(/will merge with/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^rename$/i }));
    expect(onRename).toHaveBeenCalledWith("Floor Press");
  });
});
