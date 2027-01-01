import { describe, it, expect } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { Input } from "../src/components/ui/Input";

const box = () => screen.getByRole<HTMLInputElement>("textbox");
const picked = () => box().value.slice(box().selectionStart!, box().selectionEnd!);
/** A tap, as a browser takes one: the focus first, then the caret where the finger was. */
const tap = () =>
  act(async () => {
    box().focus();
    box().setSelectionRange(3, 3);
    await new Promise((done) => requestAnimationFrame(done));
  });

describe("Input", () => {
  // With the caret after it, typing 200 over a 150 made 150200.
  it.each(["decimal", "numeric"] as const)("picks a %s number out when it is tapped, so typing replaces it", async (inputMode) => {
    render(<Input aria-label="Amount" inputMode={inputMode} defaultValue="150" />);
    await tap();
    expect(picked()).toBe("150");
  });

  it("does so before the first key too, when the focus comes by script", () => {
    render(<Input aria-label="Amount" inputMode="decimal" defaultValue="150" />);
    act(() => box().focus());
    expect(picked()).toBe("150");
  });

  it("leaves what has been typed since alone", async () => {
    render(<Input aria-label="Amount" inputMode="decimal" defaultValue="150" />);
    await act(async () => {
      box().focus();
      box().value = "2";
      box().setSelectionRange(1, 1);
      await new Promise((done) => requestAnimationFrame(done));
    });
    expect(picked()).toBe("");
  });

  it("leaves words alone", async () => {
    render(<Input aria-label="Name" defaultValue="Oats" />);
    await tap();
    expect(picked()).toBe("");
  });
});
