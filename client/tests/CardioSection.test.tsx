import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { CardioSection } from "../src/features/gym/CardioSection";
import { createQueryClient } from "../src/lib/queryClient";
import * as apiModule from "../src/lib/api";
import { ApiError } from "../src/lib/api";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }),
}));

function open(post: () => Promise<unknown>) {
  const spy = vi.spyOn(apiModule, "api").mockImplementation(async (path: string, init?: RequestInit) => {
    if (init?.method === "POST" && path === "/api/cardio") return post() as never;
    if (path.startsWith("/api/cardio")) return [] as never;
    throw new Error(`unmocked path: ${path}`);
  });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <CardioSection sessionId={null} date="2026-08-16" dayType={1} />
    </QueryClientProvider>,
  );
  const body = () => JSON.parse(String(spy.mock.calls.find(([, o]) => o?.method === "POST")![1]!.body));
  return { body };
}

async function fill(values: Record<string, string>) {
  await userEvent.click(screen.getByRole("button", { name: "Add cardio" }));
  const sheet = within(await screen.findByRole("dialog", { name: "Cardio" }));
  for (const [label, text] of Object.entries(values)) await userEvent.type(sheet.getByLabelText(label), text);
  return sheet;
}

afterEach(() => vi.restoreAllMocks());

describe("adding cardio", () => {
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
    await userEvent.click(screen.getByRole("button", { name: "Add cardio" }));
    expect(await screen.findByLabelText("Cardio exercise")).toHaveValue("");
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
