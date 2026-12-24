import { describe, it, expect } from "vitest";
import { cn } from "../src/lib/cn";

describe("cn", () => {
  it("leaves the app's own utilities alone", () => {
    expect(cn("figure", "text-3xl", "lbl").split(" ").sort()).toEqual(["figure", "lbl", "text-3xl"]);
  });
});
