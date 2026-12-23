import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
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
