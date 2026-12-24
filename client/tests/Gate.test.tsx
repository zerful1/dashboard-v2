import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { AuthShell } from "../src/layout/AuthShell";
import * as landModule from "../src/land/draw";
import * as lettersModule from "../src/land/letters";

afterEach(() => vi.restoreAllMocks());

describe("the frame outside the app", () => {
  // The crash screen is drawn with it: if the land is what crashed, the screen must still say so.
  it("still says its piece when the land can't be drawn", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const cut = vi.spyOn(lettersModule, "sizeToFit").mockImplementation(() => {
      throw new Error("no land");
    });
    vi.spyOn(landModule, "drawDeskLand").mockImplementation(() => {
      throw new Error("no land");
    });
    render(<AuthShell alert title="This screen failed to load." />);
    expect(cut).toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("This screen failed to load.");
  });

  it("names the app in its letters, hidden from a screen reader that hears it once in words", () => {
    const { container } = render(<AuthShell title="Create an account" />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Create an account");
    expect(screen.getByText("Dashboard")).toHaveClass("sr-only");
    expect([...container.querySelectorAll(".cut-edge")].map((e) => e.textContent).join("")).toBe("DASHBOARD");
    expect(container.querySelector(".cut-edge")!.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
