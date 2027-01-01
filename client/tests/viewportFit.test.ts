import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { clientPath } from "./clientRoot";

const CSS = readFileSync(clientPath("src/styles.css"), "utf8");
const HTML = readFileSync(clientPath("src/index.html"), "utf8");

/** The body of the first `@media (max-width: 600px)` block, braces balanced. */
function phoneBlock(css: string): string {
  const start = css.indexOf("@media (max-width: 600px)");
  if (start < 0) return "";
  let depth = 0;
  for (let i = css.indexOf("{", start); i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}" && --depth === 0) return css.slice(start, i + 1);
  }
  return "";
}

/** iOS let the page pan sideways; jsdom has no layout. */
describe("the page fits the phone's width", () => {
  // sonner's phone rule set the toast strip to width: 100% AND left: 16px, running 16px past the right edge.
  it("keeps the toast strip between its margins on phones", () => {
    const block = phoneBlock(CSS);
    expect(block).toMatch(/\[data-sonner-toaster\]\s*\{[^}]*width:\s*auto/);
    expect(block).toMatch(/\[data-sonner-toast\]\s*\{[^}]*width:\s*100%/);
  });

  // An Undo toast stays up for 8 s, so at the bottom it would sit on the tabs.
  it("shows toasts at the top, clear of the bottom tabs", () => {
    expect(readFileSync(clientPath("src/App.tsx"), "utf8")).toMatch(/<Toaster[^>]*position="top-center"/);
  });

  // A double tap zoomed the page on iOS and a zoomed page pans; so on every element.
  it("stops a double tap from zooming the page, wherever it lands", () => {
    expect(CSS).toMatch(/:where\(\*\)\s*\{[^}]*touch-action:\s*manipulation/);
  });

  // The positive complement: pinch zoom stays (WCAG 1.4.4), so the fix is touch-action.
  it("still lets people pinch to zoom", () => {
    expect(HTML).not.toMatch(/maximum-scale|user-scalable\s*=\s*no/);
  });
});

/** Words for screen readers are placed on the page. In a scrolling box with no place of its own they stay behind as it scrolls, and stretch the page under it: Food ran on into 800 px of black. */
describe("a box that scrolls", () => {
  const boxes = readdirSync(clientPath("src"), { recursive: true, encoding: "utf8" })
    .filter((f) => /\.tsx$/.test(f))
    .flatMap((f) => [...readFileSync(clientPath(`src/${f}`), "utf8").matchAll(/"([^"]*\boverflow(?:-[xy])?-(?:auto|scroll)\b[^"]*)"/g)].map((m) => ({ f, box: m[1]! })));

  it("holds what is placed in it", () => {
    expect(boxes.length).toBeGreaterThan(8);
    expect(boxes.filter(({ box }) => !/(?:^|[\s:])(?:relative|absolute|fixed|sticky)(?:\s|$)/.test(box))).toEqual([]);
  });
});

/** Held sideways, an iPhone's camera stands over the first 59 px, and 590 read as 90. */
describe("a phone on its side", () => {
  it("has margins as wide as what the phone keeps for itself", () => {
    expect(CSS).toMatch(/@utility px-side \{\s*padding-inline: max\(--spacing\(5\), env\(safe-area-inset-left\)\) max\(--spacing\(5\), env\(safe-area-inset-right\)\);/);
  });

  // Beside a boundary of its own (a button, a panel in the year's grid) five is only a gap.
  it("has them on everything that goes from edge to edge", () => {
    const inside = ["Button.tsx", "AddFood.tsx", "DayPanel.tsx", "YearHead.tsx", "NotFoundPage.tsx", "WeightPage.tsx"];
    const plain = readdirSync(clientPath("src"), { recursive: true, encoding: "utf8" })
      .filter((f) => /\.tsx$/.test(f) && /["\s](?:px|inset-x)-[56](?=["\s])/.test(readFileSync(clientPath(`src/${f}`), "utf8")))
      .map((f) => f.split(/[\\/]/).pop());
    expect(plain.filter((f) => !inside.includes(f!))).toEqual([]);
    expect(readFileSync(clientPath("src/layout/PagePanel.tsx"), "utf8")).toContain("px-side");
    expect(readFileSync(clientPath("src/components/ui/Sheet.tsx"), "utf8").match(/px-side/g)).toHaveLength(2);
  });
});

/** From iOS 26 an installed app gets a blur over its top edge, unless WebKit finds a fixed box there to take a colour from. */
describe("the top edge in an installed iPhone app", () => {
  const rule = CSS.match(/@supports \(-webkit-touch-callout: none\) \{\s*@media \(display-mode: standalone\) \{\s*\.top-edge \{([^}]*)\}/)?.[1] ?? "";

  it("has a strip WebKit accepts: fixed, full width, over 10px tall and coloured", () => {
    expect(HTML).toMatch(/<body>\s*(<!--[\s\S]*?-->\s*)?<div class="top-edge" aria-hidden="true"><\/div>/);
    expect(rule).toMatch(/display:\s*block/);
    expect(rule).toMatch(/position:\s*fixed/);
    expect(rule).toMatch(/inset:\s*0 0 auto/);
    expect(rule).toMatch(/background-color:\s*var\(--color-bg\)/);
    expect(Number(rule.match(/height:\s*(\d+)px/)?.[1])).toBeGreaterThan(10);
  });

  it("paints nothing, takes no taps, and isn't there in a browser tab", () => {
    expect(rule).toMatch(/background-clip:\s*text/);
    expect(rule).toMatch(/pointer-events:\s*none/);
    expect(CSS).toMatch(/^\.top-edge \{\s*display:\s*none/m);
  });

  // Under a see-through status bar the blur stays whatever the page does.
  it("keeps the status bar opaque", () => {
    expect(HTML).not.toMatch(/name="apple-mobile-web-app-status-bar-style"/);
  });
});
