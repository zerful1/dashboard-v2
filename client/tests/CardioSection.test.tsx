import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import type { CardioEntry } from "@dashboard/shared";
import { Announcer } from "../src/components/ui/Announcer";
import { CardioSection } from "../src/features/gym/CardioSection";
import { createQueryClient } from "../src/lib/queryClient";
import * as apiModule from "../src/lib/api";
import { ApiError } from "../src/lib/api";
import { pressEnter } from "./pressEnter";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }),
}));

/** `save` answers what is sent; `logged` is the day's cardio, read afresh each time. */
function open(save: () => Promise<unknown>, logged: () => CardioEntry[] = () => []) {
  const spy = vi.spyOn(apiModule, "api").mockImplementation(async (path: string, init?: RequestInit) => {
    if (init?.method === "POST" && path === "/api/cardio") return save() as never;
    if (init?.method === "PATCH" && path === "/api/cardio/c1") return save() as never;
    if (path.startsWith("/api/workouts/session?")) return (logged().length ? { id: "ws1", sets: [], cardio: logged() } : null) as never;
    throw new Error(`unmocked path: ${path}`);
  });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <CardioSection date="2026-08-16" dayType={1} />
      <Announcer />
    </QueryClientProvider>,
  );
  const body = () => JSON.parse(String(spy.mock.calls.find(([, o]) => o?.method)![1]!.body));
  return { body };
}

async function fill(values: Record<string, string>) {
  await userEvent.click(screen.getByRole("button", { name: "Add cardio" }));
  const sheet = within(await screen.findByRole("dialog", { name: "Cardio" }));
  for (const [label, text] of Object.entries(values)) await userEvent.type(sheet.getByLabelText(label), text);
  return sheet;
}

afterEach(() => vi.restoreAllMocks());

const ENTRY: CardioEntry = {
  id: "c1", user_id: "u1", session_id: "ws1", exercise: "Treadmill", distance_miles: null, duration_minutes: 20, speed: null,
  incline: null, calories_burned: null, created_at: "2026-08-16T18:00:00.000Z",
};

describe("deleting cardio", () => {
  // The list closes up under the finger, so the second half of a double tap was on the next entry's cross.
  it("takes one entry away on a double tap", async () => {
    let logged = [ENTRY, { ...ENTRY, id: "c2", exercise: "Bike" }];
    const gone: string[] = [];
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string, init?: RequestInit) => {
      if (init?.method === "DELETE") {
        const id = path.split("/").at(-1)!;
        gone.push(id);
        logged = logged.filter((e) => e.id !== id);
        return undefined as never;
      }
      return { id: "ws1", sets: [], cardio: logged } as never;
    });
    vi.spyOn(performance, "now").mockReturnValue(1000);
    render(
      <QueryClientProvider client={createQueryClient()}>
        <CardioSection date="2026-08-16" dayType={1} />
      </QueryClientProvider>,
    );
    await userEvent.click(await screen.findByRole("button", { name: "Delete Treadmill" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Delete Treadmill" })).toBeNull());
    await userEvent.click(screen.getByRole("button", { name: "Delete Bike" }));
    expect(gone).toEqual(["c1"]);
    vi.mocked(performance.now).mockReturnValue(1500);
    await userEvent.click(screen.getByRole("button", { name: "Delete Bike" }));
    await waitFor(() => expect(gone).toEqual(["c1", "c2"]));
  });
});

describe("adding cardio", () => {
  // The first may have been saved and only its answer lost: under the same id the server keeps one.
  it("sends the same entry under the same id after a failure, and the next one under its own", async () => {
    let fails = 1;
    const save = vi.fn(() => (fails-- > 0 ? Promise.reject(new TypeError("Failed to fetch")) : Promise.resolve({})));
    open(save);
    const ids = () => vi.mocked(apiModule.api).mock.calls.filter(([, o]) => o?.method === "POST").map(([, o]) => JSON.parse(String(o!.body)).id);
    let sheet = await fill({ "Cardio exercise": "Walk" });
    await userEvent.click(sheet.getByRole("button", { name: "Log cardio" }));
    await waitFor(() => expect(sheet.getByRole("button", { name: "Log cardio" })).toBeEnabled());
    await userEvent.click(sheet.getByRole("button", { name: "Log cardio" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Cardio" })).toBeNull());
    sheet = await fill({ "Cardio exercise": "Walk" });
    await userEvent.click(sheet.getByRole("button", { name: "Log cardio" }));
    await waitFor(() => expect(ids()).toHaveLength(3));
    const [first, again, next] = ids();
    expect(first).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(again).toBe(first);
    expect(next).not.toBe(first);
  });

  it("keeps the sheet and what was typed when the save fails", async () => {
    open(() => Promise.reject(new ApiError(500, "boom")));
    const sheet = await fill({ "Cardio exercise": "Treadmill", "Distance (mi)": "2.5" });
    await userEvent.click(sheet.getByRole("button", { name: "Log cardio" }));

    await waitFor(() => expect(sheet.getByRole("button", { name: "Log cardio" })).toBeEnabled());
    expect(screen.getByRole("dialog", { name: "Cardio" })).toBeInTheDocument();
    expect(sheet.getByLabelText("Cardio exercise")).toHaveValue("Treadmill");
    expect(sheet.getByLabelText("Distance (mi)")).toHaveValue("2.5");
  });

  it("closes and clears once the save succeeds", async () => {
    open(async () => ({}));
    const sheet = await fill({ "Cardio exercise": "Treadmill" });
    await userEvent.click(sheet.getByRole("button", { name: "Log cardio" }));

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Cardio" })).toBeNull());
    // Its row is behind the sheet as it closes, so it is said.
    await waitFor(() => expect(document.querySelector("#announcer")).toHaveTextContent("Treadmill logged"));
    await userEvent.click(screen.getByRole("button", { name: "Add cardio" }));
    expect(await screen.findByLabelText("Cardio exercise")).toHaveValue("");
  });

  // A set's boxes do the same: from the name on to the figures, and from a figure it logs.
  it("goes on from the name on Enter, and logs from a figure", async () => {
    const { body } = open(async () => ({}));
    const sheet = await fill({ "Cardio exercise": "Treadmill{Enter}" });
    expect(sheet.getByLabelText("Distance (mi)")).toHaveFocus();
    expect(screen.getByRole("dialog", { name: "Cardio" })).toBeInTheDocument();
    await userEvent.keyboard("2.5");
    pressEnter();
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Cardio" })).toBeNull());
    expect(body()).toMatchObject({ exercise: "Treadmill", distance_miles: 2.5 });
  });

  // The server takes whole minutes and calories; commas are decimals, as elsewhere.
  it("reads a comma as a decimal point and rounds minutes and calories", async () => {
    const { body } = open(async () => ({}));
    const sheet = await fill({
      "Cardio exercise": "Treadmill",
      "Distance (mi)": "2,5",
      "Duration (min)": "22,5",
      "Calories (kcal)": "180.4",
    });
    await userEvent.click(sheet.getByRole("button", { name: "Log cardio" }));

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Cardio" })).toBeNull());
    expect(body()).toMatchObject({ distance_miles: 2.5, duration_minutes: 23, calories_burned: 180, speed: null });
  });

  it("won't log a box that isn't a number, rather than dropping it", async () => {
    open(async () => ({}));
    const sheet = await fill({ "Cardio exercise": "Treadmill", "Duration (min)": "1:30" });
    expect(sheet.getByRole("button", { name: "Log cardio" })).toBeDisabled();
    expect(sheet.getByLabelText("Duration (min)")).toHaveAccessibleDescription("Numbers only");
  });

  // The server refused these, and all it said was "Validation failed".
  it("says how far a figure may go, before anything is sent", async () => {
    open(async () => ({}));
    const sheet = await fill({ "Cardio exercise": "Treadmill", "Calories (kcal)": "10001" });
    expect(sheet.getByLabelText("Calories (kcal)")).toHaveAccessibleDescription("Up to 10,000 kcal");
    expect(sheet.getByRole("button", { name: "Log cardio" })).toBeDisabled();
    await userEvent.type(sheet.getByLabelText("Calories (kcal)"), "{Backspace}");
    expect(sheet.getByRole("button", { name: "Log cardio" })).toBeEnabled();
  });
});

// It could only be deleted and typed again.
describe("putting a cardio entry right", () => {
  const RUN: CardioEntry = {
    id: "c1", user_id: "u1", session_id: "ws1", exercise: "Treadmill", distance_miles: 2.5, duration_minutes: 51,
    speed: null, incline: null, calories_burned: 180, created_at: null,
  };
  const entry = () => screen.findByRole("button", { name: /^Treadmill/ });

  it("opens on what was logged, and saves the whole of it", async () => {
    let now = RUN;
    const { body } = open(async () => (now = { ...RUN, duration_minutes: 15 }), () => [now]);
    await userEvent.click(await entry());
    const sheet = within(await screen.findByRole("dialog", { name: "Treadmill" }));
    expect(sheet.getByLabelText("Distance (mi)")).toHaveValue("2.5");
    expect(sheet.getByLabelText("Speed (mph)")).toHaveValue("");
    await userEvent.clear(sheet.getByLabelText("Duration (min)"));
    await userEvent.type(sheet.getByLabelText("Duration (min)"), "15");
    await userEvent.click(sheet.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(body()).toEqual({ exercise: "Treadmill", distance_miles: 2.5, duration_minutes: 15, speed: null, incline: null, calories_burned: 180 });
    expect(await screen.findByText("2.5 mi, 15 min, 180 kcal")).toBeInTheDocument();
    await waitFor(() => expect(document.querySelector("#announcer")).toHaveTextContent("Treadmill saved"));
  });

  it("keeps what was typed when the save fails, and starts from the saved figures the next time", async () => {
    open(() => Promise.reject(new ApiError(500, "boom")), () => [RUN]);
    await userEvent.click(await entry());
    let sheet = within(await screen.findByRole("dialog", { name: "Treadmill" }));
    // A tap selects the figure, so typing replaces it.
    await userEvent.type(sheet.getByLabelText("Duration (min)"), "5");
    await userEvent.click(sheet.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sheet.getByRole("button", { name: "Save" })).toBeEnabled());
    expect(sheet.getByLabelText("Duration (min)")).toHaveValue("5");
    // And it can still be written in, which a sheet on its way out can't.
    await userEvent.type(sheet.getByLabelText("Duration (min)"), "16");
    expect(sheet.getByLabelText("Duration (min)")).toHaveValue("16");

    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await userEvent.click(await entry());
    sheet = within(await screen.findByRole("dialog", { name: "Treadmill" }));
    expect(sheet.getByLabelText("Duration (min)")).toHaveValue("51");
  });

  it("leaves a half-typed new entry alone", async () => {
    open(async () => ({}), () => [RUN]);
    await screen.findByText("2.5 mi, 51 min, 180 kcal");
    await userEvent.click(screen.getByRole("button", { name: "Add another" }));
    await userEvent.type(await screen.findByLabelText("Cardio exercise"), "Row");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await userEvent.click(await entry());
    expect(await screen.findByLabelText("Cardio exercise")).toHaveValue("Treadmill");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await userEvent.click(screen.getByRole("button", { name: "Add another" }));
    expect(await screen.findByLabelText("Cardio exercise")).toHaveValue("Row");
  });
});
