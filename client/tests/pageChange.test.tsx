import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { Trail } from "../src/layout/Trail";
import { StandInLand } from "../src/land/LandProvider";
import { PlaceName } from "../src/land/PlaceName";
import { drawLetters } from "../src/land/draw";

vi.mock("../src/land/draw", async (real) => ({
  ...(await real<typeof import("../src/land/draw")>()),
  drawLetters: vi.fn(() => ({ url: "blob:name", h: 10, top: 0, picture: new Image() })),
}));

describe("a page change", () => {
  // The address in the router stays put here, as it does while the next page is still being built.
  const menu = (at: string) => (
    <MemoryRouter initialEntries={["/weight"]}>
      <Trail mapOpen={false} onMap={() => {}} onGo={() => {}} at={at} />
    </MemoryRouter>
  );
  const going = (el: HTMLElement) => [...el.querySelectorAll("[data-going]")].map((a) => a.textContent);

  it("moves the menu's marker at the tap, before the page has arrived", () => {
    const { container, rerender } = render(menu("/weight"));
    expect(going(container)).toEqual(["Weight"]);
    fireEvent.click(within(container).getByRole("link", { name: "Gym" }));
    expect(going(container)).toEqual(["Gym"]);

    // Once it has arrived the address decides again, so a swipe back is not overruled by the old tap.
    rerender(menu("/gym"));
    expect(going(container)).toEqual(["Gym"]);
    rerender(menu("/weight"));
    expect(going(container)).toEqual(["Weight"]);
  });

  it("leaves the marker alone when the tap opens another tab", () => {
    const { container } = render(menu("/weight"));
    fireEvent.click(within(container).getByRole("link", { name: "Gym" }), { ctrlKey: true });
    expect(going(container)).toEqual(["Weight"]);
  });

  describe("the page's name", () => {
    beforeEach(() => vi.mocked(drawLetters).mockClear());

    it("is drawn once, and the other names are drawn ahead", () => {
      vi.useFakeTimers();
      const view = { w: 390, h: 780 };
      const name = (index: number, label: string) => (
        <StandInLand>
          <PlaceName key={label} name={label} index={index} view={view} wide={false} />
        </StandInLand>
      );
      const { rerender, container } = render(name(0, "Home"));
      expect(drawLetters).toHaveBeenCalledTimes(1);
      expect(container.innerHTML).toContain("blob:name");
      vi.advanceTimersByTime(5000);
      expect(drawLetters).toHaveBeenCalledTimes(7);
      rerender(name(2, "Gym"));
      rerender(name(0, "Home"));
      expect(drawLetters).toHaveBeenCalledTimes(7);
      vi.useRealTimers();
    });
  });
});
