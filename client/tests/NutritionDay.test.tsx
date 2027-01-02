import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DayFigure } from "../src/features/nutrition/DayFigure";
import { DiaryList, timeOf } from "../src/features/nutrition/DiaryList";
import { LabelStrip } from "../src/features/nutrition/LabelStrip";
import { deriveDay } from "../src/features/nutrition/deriveDay";
import type { FoodLogEntry, NutritionTarget } from "@dashboard/shared";

const cut: NutritionTarget = {
  id: "t", user_id: "u", effective_from: "2026-06-09", goal_mode: "cut",
  calories: 2402, protein_g: 180, fat_g: 93, carbs_g: 210, created_at: "",
};
const entry = (over: Partial<FoodLogEntry>): FoodLogEntry => ({
  id: "e1", user_id: "u", date: "2026-09-23", logged_at: "2026-09-23T07:10:00.000Z", food_item_id: null,
  name: "Oats", quantity: 60, unit: "g", calories: 225, protein_g: 7, fat_g: 4, carbs_g: 36,
  fibre_g: null, sugar_g: null, sat_fat_g: null, salt_g: null, ...over,
});

/** The day's big figure; its unit and what was eaten are said under it. */
const figure = () => document.querySelector<HTMLElement>('[data-part="figure"]')!;
const macro = (name: RegExp) => screen.getByRole("img", { name });

describe("DayFigure", () => {
  it("shows kcal left against the target, and what was eaten", () => {
    render(<DayFigure summary={deriveDay([entry({ calories: 1640 })], [cut], "2026-09-23")} onSetTargets={() => {}} />);
    expect(figure()).toHaveTextContent(/^762$/);
    expect(screen.getByText("kcal left")).toBeInTheDocument();
    expect(figure()).not.toHaveClass("text-caution");
    expect(screen.getByText("1,640 eaten of 2,402")).toBeInTheDocument();
  });

  // The figure's glyph box reaches up over the date and Targets, and took their taps.
  it("lets taps through the figure", () => {
    render(<DayFigure summary={deriveDay([], [cut], "2026-09-23")} onSetTargets={() => {}} />);
    expect(figure()).toHaveClass("pointer-events-none");
  });

  it("turns amber past the target", () => {
    render(<DayFigure summary={deriveDay([entry({ calories: 2522 })], [cut], "2026-09-23")} onSetTargets={() => {}} />);
    expect(figure()).toHaveTextContent(/^120$/);
    expect(screen.getByText("kcal over")).toBeInTheDocument();
    expect(figure()).toHaveClass("text-caution");
  });

  // Over target, the part past the goal is amber stripes; protein is never "over".
  it("draws the excess past a macro's target as stripes, and never for protein", () => {
    const summary = deriveDay([entry({ protein_g: 200, carbs_g: 230 })], [cut], "2026-09-23");
    render(<DayFigure summary={summary} onSetTargets={() => {}} />);
    expect(macro(/^Carbs 230 of 210/).querySelector(".bar-over")).not.toBeNull();
    const protein = macro(/^Protein 200 of 180/);
    expect(protein.querySelector(".bar-over")).toBeNull();
    // Full, and no longer than the target's lengths.
    const white = [...protein.querySelectorAll("rect.fill-accent")].map((r) => Number(r.getAttribute("width")));
    expect(white.reduce((a, w) => a + w, 0)).toBeCloseTo(1000);
    expect(screen.getByText("200")).not.toHaveClass("text-caution");
  });

  // The positive complement: under target there is a fill and no stripes.
  it("draws an under-target macro as a plain white fill", () => {
    const summary = deriveDay([entry({ protein_g: 20, carbs_g: 20 })], [cut], "2026-09-23");
    render(<DayFigure summary={summary} onSetTargets={() => {}} />);
    const carbs = macro(/^Carbs 20 of 210 grams$/);
    expect(Number(carbs.querySelector("rect.fill-accent")!.getAttribute("width"))).toBeGreaterThan(0);
    expect(carbs.querySelector(".bar-over")).toBeNull();
  });

  it("shows kcal eaten, and offers to set targets, when there are none", async () => {
    const onSetTargets = vi.fn();
    render(<DayFigure summary={deriveDay([entry({})], [], "2026-09-23")} onSetTargets={onSetTargets} />);
    expect(figure()).toHaveTextContent(/^225$/);
    expect(screen.getByText("kcal eaten")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Set targets" }));
    expect(onSetTargets).toHaveBeenCalled();
    expect(screen.queryByText(/left/)).not.toBeInTheDocument();
  });
});

describe("DiaryList", () => {
  it("shows time, name, amount and kcal", () => {
    render(<DiaryList entries={[entry({})]} onSelect={() => {}} />);
    expect(screen.getByText(timeOf("2026-09-23T07:10:00.000Z"))).toBeInTheDocument();
    expect(screen.getByText("Oats")).toBeInTheDocument();
    expect(screen.getByText("60 g")).toBeInTheDocument();
    expect(screen.getByText("225")).toBeInTheDocument();
    expect(screen.getByText("7 g protein, 36 g carbs, 4 g fat")).toBeInTheDocument();
  });

  it("groups the day by meal, each with its calories, and draws no empty meal", () => {
    const at = (h: number) => new Date(2026, 8, 23, h).toISOString();
    render(
      <DiaryList
        entries={[
          entry({ logged_at: at(8), calories: 1000.4 }),
          entry({ id: "e2", name: "Eggs", logged_at: at(9), calories: 200.4 }),
          entry({ id: "e3", name: "Curry", logged_at: at(19), calories: 700 }),
        ]}
        onSelect={() => {}}
      />,
    );
    expect(screen.getAllByRole("heading").map((h) => h.textContent)).toEqual(["Breakfast", "Dinner"]);
    const breakfast = within(screen.getByRole("region", { name: "Breakfast" }));
    // As its rows show them, 1,000 and 200, not the 1,201 their fractions come to.
    expect(breakfast.getByText("1,200 kcal")).toBeInTheDocument();
    expect(breakfast.getAllByRole("button")).toHaveLength(2);
    expect(within(screen.getByRole("region", { name: "Dinner" })).getByText("Curry")).toBeInTheDocument();
  });

  it("does not let an unsaved entry be opened", () => {
    render(<DiaryList entries={[entry({ id: "optimistic-1" })]} onSelect={() => {}} />);
    expect(screen.getByRole("button", { name: /Oats/ })).toBeDisabled();
  });

  // After a name of 90 letters it was cut off with the end of the name.
  it("writes how much there was where a long name can't cut it off", () => {
    const name = "Slow-cooked beef and ale stew with suet dumplings, buttered cabbage and mash";
    render(<DiaryList entries={[entry({ id: "e1", name }), entry({ id: "e2" })]} onSelect={() => {}} />);
    const [long, short] = [screen.getByText(name), screen.getByText("Oats")].map((n) => n.closest(".line-clamp-2")!);
    expect(long).not.toHaveTextContent("60 g");
    expect(long!.parentElement).toHaveTextContent(/60 g/);
    expect(short).toHaveTextContent("Oats 60 g");
  });

  it("says so when nothing is logged", () => {
    render(<DiaryList entries={[]} onSelect={() => {}} />);
    expect(screen.getByText("Nothing logged")).toBeInTheDocument();
    // The empty stops are a drawing, not meals with anything in them.
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
  });
});

describe("LabelStrip", () => {
  // The migrated June days know no label nutrients at all.
  it("shows a dash, not zero, when nothing is known", () => {
    render(<LabelStrip labels={deriveDay([entry({}), entry({ id: "e2" })], [], "2026-09-23").labels} />);
    expect(screen.getAllByText("—")).toHaveLength(4);
    expect(screen.queryByText("0 g")).not.toBeInTheDocument();
  });

  it("marks a total partial when some foods lack it", () => {
    const labels = deriveDay([entry({ fibre_g: 6 }), entry({ id: "e2" })], [], "2026-09-23").labels;
    render(<LabelStrip labels={labels} />);
    expect(screen.getByText("6 g")).toBeInTheDocument();
    expect(screen.getByText("(partial)")).toBeInTheDocument();
  });
});
