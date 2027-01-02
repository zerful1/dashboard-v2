import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, waitFor } from "@testing-library/react";
import { HomeRoad } from "../src/features/home/HomeRoad";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Another answer coming in while the blocks slid drew the road through where they were just then, and there it stayed.
describe("Home's road", () => {
  it("waits for blocks still sliding to their places", async () => {
    let y = 100;
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      const top = this.hasAttribute("data-node") ? y : 0;
      return { left: 0, right: 10, width: 10, height: 10, top, bottom: top + 10 } as DOMRect;
    });
    const day = () => (
      <div>
        <HomeRoad wide={false} />
        <div data-item="food" data-glide="food"><i data-node="here" /></div>
      </div>
    );
    const { container, rerender } = render(day());
    const road = () => container.querySelector("[data-road]")!.innerHTML;
    expect(road()).toContain("105");
    // From above the screen: it began in mid-air, beside the last letter of the page's name.
    expect(road()).toContain("M5.0 -600.0");

    let arrive!: () => void;
    let moving = [{ effect: null as unknown, finished: new Promise<void>((done) => (arrive = done)) }];
    vi.stubGlobal("KeyframeEffect", class { constructor(public target: Element) {} });
    moving[0]!.effect = new KeyframeEffect(container.querySelector("[data-glide]"), []);
    (container.firstElementChild as HTMLElement).getAnimations = () => moving as unknown as Animation[];
    y = 150;
    rerender(day());
    expect(road()).not.toContain("155");
    y = 200;
    moving = [];
    await act(async () => arrive());
    await waitFor(() => expect(road()).toContain("205"));
  });
});
