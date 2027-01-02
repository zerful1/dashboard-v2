import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { clientPath } from "./clientRoot";

const CSS = readFileSync(clientPath("src/styles.css"), "utf8");

function token(name: string): string {
  const m = CSS.match(new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})\\b`));
  if (!m) throw new Error(`--color-${name} is missing or not a six-digit hex`);
  return m[1]!.toLowerCase();
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

describe("the palette", () => {
  // Every text colour stays legible on every ground it sits on; `dim` is decoration only.
  for (const fg of ["text", "muted", "good", "caution", "negative"]) {
    for (const ground of ["bg", "surface"]) {
      it(`${fg} on ${ground} is at least 4.5:1`, () => {
        expect(contrast(token(fg), token(ground))).toBeGreaterThanOrEqual(4.5);
      });
    }
  }

  it("is black and white: a black page, and white as the only accent", () => {
    expect(token("bg")).toBe("#000000");
    expect(token("accent")).toBe("#ffffff");
  });

  // There every word would be a white block: Chrome paints a stroke in the text's colour, whatever it is set to.
  it("leaves no halo round words in high contrast", () => {
    expect(CSS).toMatch(/@media \(forced-colors: active\) \{\s*\* \{\s*-webkit-text-stroke: 0 !important;/);
  });

  // It leaves drawings in our own colours, and white on a white theme is nothing at all.
  it("has one of the system's colours for each of ours in high contrast", () => {
    const names = (css: string, value: string) => [...css.matchAll(new RegExp(`--color-([a-z]+): ${value};`, "g"))].map((m) => m[1]).sort();
    const [ours, theirs] = [CSS.slice(CSS.indexOf("@theme"), CSS.indexOf("@layer")), CSS.slice(CSS.indexOf("@media (forced-colors"))];
    expect(names(ours, "#[0-9a-f]{6}")).toContain("accent");
    expect(names(theirs, "(?:Canvas|CanvasText|GrayText)")).toEqual(names(ours, "#[0-9a-f]{6}"));
  });

  it("lays no box over the words of a white block in high contrast", () => {
    expect(CSS.slice(CSS.indexOf("@media (forced-colors"))).toMatch(/\.text-bg \{\s*forced-color-adjust: none;/);
  });

  // The tint is dropped, and nothing else marked the row that was picked.
  it("draws a line round what is picked in high contrast", () => {
    const forced = CSS.slice(CSS.indexOf("@media (forced-colors"));
    expect(forced.slice(0, forced.indexOf("\n}"))).toMatch(/\.bg-accent\\\/10 \{\s*outline: 2px solid;/);
  });

  // The box of one line covers the foot of the line above it.
  it("draws page names solid there, and big figures without a box", () => {
    expect(CSS).toMatch(/@utility cut-edge \{[^}]*@media \(forced-colors: active\) \{\s*color: var\(--color-text\);\s*forced-color-adjust: none;/);
    // At every width: on a phone the box covered "Today", over Home's figure.
    const forced = CSS.slice(CSS.indexOf("@media (forced-colors"));
    expect(forced.slice(0, forced.indexOf("\n}"))).toMatch(/\n {2}\.figure:not\(input\) \{\s*forced-color-adjust: none;/);
  });

  // Drawn for a black page, the maps' names stood in black smears on a white theme.
  it("turns the land over on a white theme, and leaves the muscles on their black body", () => {
    expect(CSS).toMatch(/@media \(forced-colors: active\) and \(prefers-color-scheme: light\) \{\s*canvas:not\(\[data-own-ground\] canvas\) \{\s*filter: invert\(1\);/);
    expect(readFileSync(clientPath("src/features/gym/muscles/MuscleBodies.tsx"), "utf8")).toContain("<div ref={host} data-own-ground ");
  });

  // It leaves gradients out, and this one is all that marks a day that went over.
  it("keeps the stripes of a day over its target there", () => {
    expect(CSS).toMatch(/@utility bar-over \{[^}]*forced-color-adjust: none;/);
  });

  it("names colours by their job, so sage and gold are gone", () => {
    expect(CSS).not.toMatch(/--color-(sage|gold)\b/);
  });
});
