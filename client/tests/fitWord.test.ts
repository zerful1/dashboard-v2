import { describe, expect, it } from "vitest";
import { fitWord } from "../src/lib/fitWord";

describe("a day's name in its place", () => {
  it("is as large as it may be when it fits", () => {
    expect(fitWord("Push", 339, 88)).toBe(88);
    expect(fitWord("Push day", 339, 88)).toBe(88);
  });

  it("is smaller for a long word", () => {
    expect(fitWord("Shoulders", 339, 88)).toBe(52);
  });

  // "Shoulders/Arms" was one word of fourteen letters, and a phone broke it inside "Arms".
  it("may break after a slash", () => {
    expect(fitWord("Shoulders/Arms", 339, 88)).toBe(fitWord("Shoulders/ Arms", 339, 88));
    expect(fitWord("Shoulders/Arms", 339, 88)).toBeGreaterThan(fitWord("ShouldersxArms", 339, 88));
  });

  // Six short words took six lines at full size, and Start workout was under the screen.
  it("never takes more height than two lines at full size", () => {
    const size = fitWord("Legs and abs and a bit of arms", 339, 88);
    expect(size).toBeLessThan(60);
    expect(size).toBeGreaterThan(36);
    expect(fitWord("a b c d e f g h i j k l m n o", 60, 31)).toBeGreaterThan(11);
  });
});
