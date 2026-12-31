import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Band } from "../src/components/ui/Band";

// Layout itself can't be seen in jsdom: from 1024 to 1279 px the title line's words shrink to leave the name its room.
describe("Band", () => {
  it("draws its names and figures smaller below xl", () => {
    render(<Band>figures</Band>);
    expect(screen.getByText("figures")).toHaveClass("max-xl:[&_.place]:text-[1.75rem]", "max-xl:[&_.figure]:text-[56px]");
  });
});
