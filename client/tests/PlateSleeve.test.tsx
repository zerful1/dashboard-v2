import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { STANDARD_PLATES_KG } from "@dashboard/shared";
import { PlateSleeve } from "../src/features/gym/PlateSleeve";

/** A drawn plate, found by the number over it: the column says whether it moves, the shape how tall it is. */
const column = (img: HTMLElement, label: string) => within(img).getByText(label).closest<HTMLElement>("[data-moves]")!;
const tall = (img: HTMLElement, label: string) => parseFloat(column(img, label).querySelector<HTMLElement>("[data-plate]")!.style.height);

describe("PlateSleeve", () => {
  it("says in words what stays on and what comes on and off, when there are outer plates", () => {
    render(<PlateSleeve inner={[15]} outer={[10, 2.5]} />);
    expect(
      screen.getByRole("img", {
        name: "Each side: 15 kg stays on; 10 kg and 2.5 kg come on and off",
      }),
    ).toBeInTheDocument();
  });

  it("says there are no plates when there are none", () => {
    render(<PlateSleeve inner={[]} />);
    expect(screen.getByRole("img", { name: "No plates" })).toBeInTheDocument();
  });

  it("says in words which plates are on each side, when there are no outer plates", () => {
    render(<PlateSleeve inner={[25, 2.5]} />);
    expect(screen.getByRole("img", { name: "Each side: 25 kg and 2.5 kg" })).toBeInTheDocument();
  });

  it("labels each plate with its number, inner then outer, in the order given", () => {
    render(<PlateSleeve inner={[25, 2.5]} outer={[10, 1.25]} />);
    const labels = within(screen.getByRole("img")).getAllByText(/^[\d.]+$/);
    expect(labels.map((el) => el.textContent)).toEqual(["25", "2.5", "10", "1.25"]);
  });

  it("marks outer plates as the ones that move, and inner plates as staying on", () => {
    render(<PlateSleeve inner={[15]} outer={[10]} />);
    const img = screen.getByRole("img");
    expect(column(img, "15")).toHaveAttribute("data-moves", "false");
    expect(column(img, "10")).toHaveAttribute("data-moves", "true");
  });

  it("draws a heavier plate taller than a lighter one, and keeps the smallest tall enough for its label", () => {
    render(<PlateSleeve inner={[25, 10, 1.25]} />);
    const img = screen.getByRole("img");
    expect(tall(img, "25")).toBeGreaterThan(tall(img, "10"));
    expect(tall(img, "1.25")).toBeGreaterThanOrEqual(20);
  });

  // 5, 2.5 and 1.25 kg were all 24px.
  it("draws every standard plate at its own height, clearly taller than the next one down", () => {
    render(<PlateSleeve inner={[...STANDARD_PLATES_KG]} />);
    const img = screen.getByRole("img");
    const heights = STANDARD_PLATES_KG.map((kg) => tall(img, String(kg)));
    expect(heights).toHaveLength(7);
    for (let i = 1; i < heights.length; i++) {
      expect(heights[i - 1]! - heights[i]!, `${STANDARD_PLATES_KG[i]} kg`).toBeGreaterThanOrEqual(10);
    }
  });

  // jsdom lays nothing out, so this pins the two rules that keep neighbouring numbers apart at any width.
  it("never makes a plate's column narrower than its number, and lets the plate shrink first", () => {
    render(<PlateSleeve inner={[2.5, 1.25]} />);
    const col = column(screen.getByRole("img"), "1.25");
    expect(col).toHaveClass("min-w-min");
    expect(col.querySelector("[data-plate]")).toHaveClass("w-full");
  });

  it("scrolls inside its own box rather than pushing the page wider than the screen", () => {
    render(<PlateSleeve inner={Array(40).fill(1.25)} />);
    const img = screen.getByRole("img");
    expect(img).toHaveClass("max-w-full");
    expect(img).toHaveClass("overflow-x-auto");
  });
});
