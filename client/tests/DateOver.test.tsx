import { describe, it, expect, vi, afterEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DateOver } from "../src/components/ui/DateOver";

type WithPicker = { showPicker?: () => void };
const proto = HTMLInputElement.prototype as WithPicker;
afterEach(() => {
  delete proto.showPicker;
  vi.unstubAllGlobals();
});

const NAME = "Change date — currently today";
const draw = (mouse: boolean) => {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: mouse && query.includes("hover"), addEventListener: () => {}, removeEventListener: () => {} }));
  const onDate = vi.fn();
  const { container } = render(
    <DateOver date="2026-12-24" onDate={onDate} today="2026-12-24" now="today">
      Today
    </DateOver>,
  );
  return { onDate, input: container.querySelector("input")! };
};

describe("DateOver with a mouse and a keyboard", () => {
  // The input's day, month and year were four stops in a row with nothing to tell them apart, and a digit changed one unseen.
  it("is one button, which opens the calendar by a click or by Enter", async () => {
    const show = vi.fn();
    proto.showPicker = show;
    const { input, onDate } = draw(true);
    await userEvent.tab();
    expect(screen.getByRole("button", { name: NAME })).toHaveFocus();
    await userEvent.keyboard("5{Enter}");
    expect(show).toHaveBeenCalledTimes(1);
    expect(onDate).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: NAME }));
    expect(show).toHaveBeenCalledTimes(2);
    await userEvent.tab();
    expect(document.body).toHaveFocus();
    fireEvent.change(input, { target: { value: "2026-12-20" } });
    expect(onDate).toHaveBeenCalledWith("2026-12-20");
  });

  it("leaves the date to be typed where the calendar can't be asked for", async () => {
    const { input } = draw(true);
    await userEvent.click(screen.getByRole("button", { name: NAME }));
    expect(input).toHaveFocus();
  });
});

describe("DateOver under a finger", () => {
  // iOS opens its calendar only for a tap on the input itself.
  it("is the input itself, with nothing over it", () => {
    const { input } = draw(false);
    expect(screen.getByLabelText(NAME)).toBe(input);
    expect(screen.queryByRole("button")).toBeNull();
    expect(input).not.toHaveAttribute("aria-hidden");
    expect(input).not.toHaveAttribute("tabindex");
  });

  // The box keeps the focus once its calendar has gone, and a white frame stood round the date until the next tap.
  it("draws its ring for a keyboard, and not for a tap", () => {
    const { input } = draw(false);
    const ring = () => input.parentElement!.className.includes("has-[:focus-visible]:ring-2");
    expect(ring()).toBe(true);
    fireEvent.pointerDown(input);
    expect(ring()).toBe(false);
    fireEvent.blur(input);
    expect(ring()).toBe(true);
  });
});
