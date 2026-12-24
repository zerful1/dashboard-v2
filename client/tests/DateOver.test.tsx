import { describe, it, expect, vi, afterEach } from "vitest";
import { createEvent, fireEvent, render, screen } from "@testing-library/react";
import { DateOver } from "../src/components/ui/DateOver";

type WithPicker = { showPicker?: () => void };
const proto = HTMLInputElement.prototype as WithPicker;
afterEach(() => delete proto.showPicker);

const draw = () => {
  render(
    <DateOver date="2026-12-24" onDate={vi.fn()} today="2026-12-24" now="today">
      Today
    </DateOver>,
  );
  return screen.getByLabelText("Change date — currently today");
};
const click = (input: HTMLElement, pointerType = "mouse") => {
  fireEvent.pointerDown(input, { pointerType });
  fireEvent.click(input);
};
/** True when the key was stopped from reaching the hidden date. */
const stopped = (input: HTMLElement, key: string, init: KeyboardEventInit = {}) => {
  const e = createEvent.keyDown(input, { key, ...init });
  fireEvent(input, e);
  return e.defaultPrevented;
};

describe("DateOver on a desktop", () => {
  it("opens the calendar on a click anywhere on the words", () => {
    const show = vi.fn();
    proto.showPicker = show;
    click(draw());
    expect(show).toHaveBeenCalledTimes(1);
  });

  it("leaves a finger's tap to open the picker itself", () => {
    const show = vi.fn();
    proto.showPicker = show;
    click(draw(), "touch");
    expect(show).not.toHaveBeenCalled();
  });

  it("does nothing more where the picker is refused or missing", () => {
    const refuse = vi.fn(() => {
      throw new Error("NotAllowedError");
    });
    proto.showPicker = refuse;
    const input = draw();
    expect(() => click(input)).not.toThrow();
    expect(refuse).toHaveBeenCalled();
    delete proto.showPicker;
    expect(() => click(input)).not.toThrow();
  });

  it("stops typing from changing the date unseen after a mouse click, until focus leaves", () => {
    const input = draw();
    fireEvent.pointerDown(input, { pointerType: "mouse" });
    for (const key of ["ArrowDown", "ArrowUp", "0", "5", "Backspace"]) expect(stopped(input, key)).toBe(true);
    // Keys that move on or open the picker, and browser shortcuts, still work.
    for (const key of ["Tab", "Enter", " ", "Escape"]) expect(stopped(input, key)).toBe(false);
    expect(stopped(input, "5", { ctrlKey: true })).toBe(false);
    fireEvent.blur(input);
    expect(stopped(input, "ArrowDown")).toBe(false);
  });

  it("leaves the keys alone for the keyboard and for a finger", () => {
    const input = draw();
    expect(stopped(input, "ArrowDown")).toBe(false);
    fireEvent.pointerDown(input, { pointerType: "touch" });
    expect(stopped(input, "5")).toBe(false);
  });
});
