import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Button } from "../src/components/ui/Button";

describe("Button, in a form", () => {
  // The browser's own default is submit, so a choice inside a form would have sent it.
  it("sends a form only when it is told to", () => {
    render(
      <>
        <Button>Male</Button>
        <Button type="submit">Save</Button>
      </>,
    );
    expect(screen.getByRole("button", { name: "Male" })).toHaveAttribute("type", "button");
    expect(screen.getByRole("button", { name: "Save" })).toHaveAttribute("type", "submit");
  });
});

describe("Button, under the mouse", () => {
  // Thickened rather than recoloured: the line is white at rest, and nothing moves.
  it("thickens the line under a plain word", () => {
    render(<Button variant="ghost">Edit</Button>);
    expect(screen.getByRole("button", { name: "Edit" })).toHaveClass("decoration-1", "hover:decoration-2");
  });
});

describe("Button, disabled", () => {
  // A disabled `subtle` choice took the disabled grey fill and looked like a second selection beside the selected pill.
  it("draws a disabled unchosen choice without a fill, so it can't pass for the selected one", () => {
    render(<Button variant="subtle" disabled>g</Button>);
    const button = screen.getByRole("button", { name: "g" });
    expect(button).toHaveClass("disabled:bg-transparent");
    expect(button).not.toHaveClass("disabled:bg-raised");
  });

  // A disabled primary is an outline, not a grey block: a faded white would still read as the action.
  it("outlines a disabled primary rather than greying it", () => {
    render(<Button disabled>Save</Button>);
    const button = screen.getByRole("button", { name: "Save" });
    expect(button).toHaveClass("disabled:bg-transparent", "disabled:border-edge", "disabled:text-muted");
    expect(button).not.toHaveClass("disabled:bg-raised");
  });

  // The positive complement: enabled, the primary is the one white block.
  it("is a white block when enabled", () => {
    render(<Button>Save</Button>);
    expect(screen.getByRole("button", { name: "Save" })).toHaveClass("bg-accent", "text-bg");
  });
});
