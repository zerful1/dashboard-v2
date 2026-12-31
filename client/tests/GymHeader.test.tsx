import { describe, expect, it, vi, onTestFinished } from "vitest";
import { render, screen } from "@testing-library/react";
import { GymHeader } from "../src/features/gym/GymHeader";

const TODAY = "2026-08-26";

/** The day's name as an iPhone 15 shows it, and its size. */
function heading(dayName: string, of = 5) {
  const was = window.innerWidth;
  window.innerWidth = 393;
  onTestFinished(() => void (window.innerWidth = was));
  const { container } = render(
    <GymHeader date={TODAY} today={TODAY} onDate={vi.fn()} dayName={dayName} onPickDay={vi.fn()} count={{ done: 0, of }} wide={false} />,
  );
  const h1 = screen.getByRole("heading", { level: 1 });
  return { size: parseFloat(h1.style.fontSize), breaks: container.querySelectorAll("h1 wbr").length, words: h1.textContent };
}

describe("a day's name at the top of Gym, on a phone", () => {
  it("is large when it is short", () => {
    expect(heading("Push").size).toBe(44);
  });

  // It broke in the middle of a word: "Shoulders/A", then "rms".
  it("may go on after a slash, and is small enough for its longest part", () => {
    const { size, breaks, words } = heading("Shoulders/Arms");
    expect(words).toContain("Shoulders/Arms");
    expect(breaks).toBe(1);
    // "Shoulders/" is the longest part, at 0.72 of the size a letter, in what the count leaves.
    expect(size * 0.72 * "Shoulders/".length).toBeLessThanOrEqual(393 - 40 - 26 - (24 + 17 * 5));
    expect(size).toBeGreaterThanOrEqual(28);
  });

  it("never goes below 20 px", () => {
    expect(heading("Hypertrophyupperbodyday", 12).size).toBe(20);
  });
});
