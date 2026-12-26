import { describe, it, expect, vi, afterEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { SidePanel } from "../src/components/ui/SidePanel";

/** Where each stands, in px from the top of the window: jsdom lays nothing out. */
const at = { page: 84, panel: 350 };

function show() {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    return { top: this.matches("[data-panel]") ? at.page : at.panel } as DOMRect;
  });
  render(
    <div data-panel="/gym">
      <div data-testid="page">
        <SidePanel label="Squat" name={<h2>Squat</h2>}>
          Its sessions
        </SidePanel>
      </div>
    </div>,
  );
  const panel = screen.getByRole("region", { name: "Squat" });
  panel.style.top = "56px";
  return { panel, from: () => panel.style.getPropertyValue("--from") };
}

afterEach(() => {
  vi.restoreAllMocks();
  Object.assign(at, { page: 84, panel: 350 });
});

describe("SidePanel", () => {
  // It hung below the window until the page was scrolled, and a turn of the wheel hid the lift's name.
  it("is as tall as the window has room for under it, wherever the page has been scrolled to", () => {
    const { panel, from } = show();
    expect(from()).toBe("350px");
    expect(panel).toHaveClass("max-h-[max(240px,calc(100dvh-var(--from,0px)-var(--end)))]");
    at.panel = 200;
    fireEvent.scroll(screen.getByTestId("page"));
    expect(from()).toBe("200px");
  });

  it("is no taller at the end of the page, where it would push its name under the menu", () => {
    const { from } = show();
    at.panel = 5;
    fireEvent.scroll(screen.getByTestId("page"));
    expect(from()).toBe("140px");
  });

  it("keeps its name on top of what scrolls under it", () => {
    show();
    expect(screen.getByRole("heading", { name: "Squat" }).parentElement).toHaveClass("sticky", "top-0", "bg-bg");
  });
});
