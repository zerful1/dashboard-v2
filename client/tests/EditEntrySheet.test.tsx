import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EditEntrySheet } from "../src/features/nutrition/EditEntrySheet";
import type { FoodLogEntry } from "@dashboard/shared";
import { pressEnter } from "./pressEnter";

const oats: FoodLogEntry = {
  // Logged two days after its own date, with seconds the time field can't hold.
  id: "e1", user_id: "u", date: "2026-09-23", logged_at: new Date(2026, 8, 25, 7, 10, 42).toISOString(), food_item_id: null, name: "Oats",
  quantity: 80, unit: "g", calories: 304, protein_g: 10.4, fat_g: 5.6, carbs_g: 52,
  fibre_g: null, sugar_g: null, sat_fat_g: null, salt_g: null,
};
const fake = () => ({ mutate: vi.fn(), isPending: false });
function renderSheet({ update = fake(), remove = fake(), onClose = vi.fn() } = {}) {
  render(<EditEntrySheet entry={oats} onClose={onClose} update={update as never} remove={remove as never} />);
  return { update, remove, onClose };
}
const setTime = (value: string) => fireEvent.change(screen.getByLabelText(/^Time/), { target: { value } });

describe("EditEntrySheet", () => {
  it("previews the new amount with its macros, and saves only the amount", async () => {
    const { update } = renderSheet();
    await userEvent.clear(screen.getByLabelText("Amount (g)"));
    await userEvent.type(screen.getByLabelText("Amount (g)"), "40");
    expect(screen.getByText("152").parentElement).toHaveTextContent(/^152 kcal$/);
    expect(screen.getByText("5 g protein, 26 g carbs, 3 g fat")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    // No logged_at at all: an untouched time never moves the entry.
    expect(update.mutate.mock.calls).toEqual([[{ id: "e1", quantity: 40 }]]);
    expect(update.mutate.mock.calls[0]![0]).not.toHaveProperty("logged_at");
  });

  it("saves on Enter", async () => {
    const { update, onClose } = renderSheet();
    await userEvent.clear(screen.getByLabelText("Amount (g)"));
    await userEvent.type(screen.getByLabelText("Amount (g)"), "40");
    pressEnter();
    expect(update.mutate.mock.calls).toEqual([[{ id: "e1", quantity: 40 }]]);
    expect(onClose).toHaveBeenCalled();
  });

  it("saves a new time on the entry's own date, without its amount", async () => {
    const { update } = renderSheet();
    // The clock decides the meal, so the label says which.
    expect(screen.getByLabelText("Time, breakfast")).toHaveValue("07:10");
    setTime("12:30");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(update.mutate.mock.calls[0]![0]).toEqual({ id: "e1", logged_at: new Date(2026, 8, 23, 12, 30).toISOString() });
    expect(update.mutate.mock.calls[0]![0]).not.toHaveProperty("quantity");
  });

  it("just closes when nothing changed", async () => {
    const { update, onClose } = renderSheet();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(update.mutate).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it("will not save an empty amount or an empty time", async () => {
    renderSheet();
    setTime("");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    setTime("07:10");
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
    await userEvent.clear(screen.getByLabelText("Amount (g)"));
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("says why an amount can't be saved", async () => {
    renderSheet();
    const box = screen.getByLabelText("Amount (g)");
    await userEvent.clear(box);
    await userEvent.type(box, "8o");
    expect(box).toHaveAccessibleDescription(/Numbers only$/);
    await userEvent.clear(box);
    // 3.8 kcal a gram.
    await userEvent.type(box, "8000");
    expect(box).toHaveAccessibleDescription(/Too much for one entry$/);
    expect(box).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("deletes", async () => {
    const { remove } = renderSheet();
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(remove.mutate).toHaveBeenCalledWith("e1");
  });

  // A second tap during the exit animation deleted again, and the server answered "Entry not found".
  it("deletes once, however many times Delete is tapped", async () => {
    const { remove } = renderSheet();
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(remove.mutate).toHaveBeenCalledTimes(1);
  });
});
