import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Step } from "../src/components/ui/Step";

describe("Step, the arrow to the week or day before or after", () => {
  it("moves", async () => {
    const onClick = vi.fn();
    render(<Step label="Next week" onClick={onClick} />);
    const arrow = screen.getByRole("button", { name: "Next week" });
    expect(arrow).not.toHaveAttribute("aria-disabled");
    await userEvent.click(arrow);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  // Disabled, it lost the focus on the press that reached the end, and Tab began again at the menu.
  it("stays under the keyboard at the end, and does nothing", async () => {
    const onClick = vi.fn();
    render(<Step label="Next week" end onClick={onClick} />);
    const arrow = screen.getByRole("button", { name: "Next week" });
    arrow.focus();
    await userEvent.keyboard("{Enter} ");
    expect(onClick).not.toHaveBeenCalled();
    expect(arrow).toHaveFocus();
    expect(arrow).toHaveAttribute("aria-disabled", "true");
  });
});
