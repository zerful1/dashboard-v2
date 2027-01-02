import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dropSecondTap } from "../src/lib/doubleTap";

/** Presses at a place. True when the press got through to what was there. */
function press(x: number, y: number, detail = 1): boolean {
  const heard = vi.fn();
  const button = document.body.appendChild(document.createElement("button"));
  button.addEventListener("click", heard);
  const at = { bubbles: true, cancelable: true, clientX: x, clientY: y, detail };
  button.dispatchEvent(new MouseEvent("pointerdown", at));
  // Refused, this is what keeps a box from taking the focus.
  const down = button.dispatchEvent(new MouseEvent("mousedown", at));
  button.dispatchEvent(new MouseEvent("click", at));
  button.remove();
  expect(down).toBe(heard.mock.calls.length > 0);
  return down;
}

describe("dropSecondTap", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    vi.runAllTimers();
    vi.useRealTimers();
  });

  it("swallows a press where the last one was, for 400 ms", () => {
    expect(press(200, 700)).toBe(true);
    dropSecondTap();
    vi.advanceTimersByTime(300);
    expect(press(210, 690)).toBe(false);
    vi.advanceTimersByTime(101);
    expect(press(210, 690)).toBe(true);
  });

  it("lets a press anywhere else through at once", () => {
    press(200, 700);
    dropSecondTap();
    expect(press(60, 700)).toBe(true);
    expect(press(200, 200)).toBe(true);
  });

  // They press with no place, or on nothing's first click, and have no second half to swallow.
  it("leaves the keyboard and a screen reader alone", () => {
    press(200, 700);
    dropSecondTap();
    expect(press(200, 700, 0)).toBe(true);
    press(0, 0);
    dropSecondTap();
    expect(press(0, 0)).toBe(true);
  });
});
