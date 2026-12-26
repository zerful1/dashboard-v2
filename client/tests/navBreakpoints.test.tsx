import { describe, it, expect, onTestFinished, vi } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { render, renderHook, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { useRoomy, useWide } from "../src/hooks/useWide";
import { Trail } from "../src/layout/Trail";
import { TrailHeader } from "../src/layout/TrailHeader";
import { clientPath } from "./clientRoot";

const PAGES = ["Home", "Weight", "Gym", "Food", "Insights", "Habits", "Settings"];

const phoneMenu = (at: string | null) => (
  <MemoryRouter>
    <Trail mapOpen={false} onMap={() => {}} onGo={() => {}} at={at} />
  </MemoryRouter>
);

describe("navigation", () => {
  // The two menus must switch at the same width or a band of widths has none.
  it("switches the phone menu and the desktop header at exactly the same breakpoint", () => {
    const phone = render(phoneMenu(null));
    expect(phone.container.querySelector("nav")).toHaveClass("lg:hidden");
    expect(phone.container.querySelector("nav")).not.toHaveClass("hidden");

    const desktop = render(
      <MemoryRouter>
        <TrailHeader at={null} mapOpen={false} onMap={() => {}} onGo={() => {}} />
      </MemoryRouter>,
    );
    expect(desktop.container.querySelector("nav")).toHaveClass("hidden", "lg:block");
  });

  // Read from the source: jsdom never evaluates a media query.
  it("uses one breakpoint for every hidden/flex/block switch in the layout", () => {
    const used = readdirSync(clientPath("src/layout")).flatMap(
      (f) => readFileSync(clientPath(`src/layout/${f}`), "utf8").match(/\b(?:sm|md|lg|xl|2xl):(?:hidden|flex|block)\b/g) ?? [],
    );
    // Comments that name a class count too, so one left naming an old breakpoint fails.
    expect(new Set(used.map((u) => u.split(":")[0]))).toEqual(new Set(["lg"]));
    expect(used).toEqual(expect.arrayContaining(["lg:hidden", "lg:block"]));
  });

  // Large text set in the browser moves a width in rem and not one in px, and a page came out half phone, half desktop.
  it("switches the layout at the same width in the code as in the styles", () => {
    const asked = vi.fn((_query: string) => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    vi.stubGlobal("matchMedia", asked);
    onTestFinished(() => void vi.unstubAllGlobals());
    renderHook(() => [useWide(), useRoomy()]);
    expect(new Set(asked.mock.calls.flat())).toEqual(new Set(["(min-width: 64rem)", "(min-width: 80rem)"]));
    expect(readFileSync(clientPath("src/styles.css"), "utf8")).not.toMatch(/width[^)]*\b1(02[34]|2(79|80))px/);
  });

  it("lists the seven pages in the same order on both menus", () => {
    const phone = render(phoneMenu(null));
    expect(within(phone.container).getAllByRole("link").map((a) => a.textContent?.trim())).toEqual(PAGES);

    const desktop = render(
      <MemoryRouter>
        <TrailHeader at={null} mapOpen={false} onMap={() => {}} onGo={() => {}} />
      </MemoryRouter>,
    );
    expect(within(desktop.container).getAllByRole("link").map((a) => a.textContent?.trim())).toEqual(PAGES);
  });

  it("marks the current page and its stop, and keeps the other pages readable", () => {
    const phone = render(
      <MemoryRouter initialEntries={["/weight"]}>
        <Trail mapOpen={false} onMap={() => {}} onGo={() => {}} at="/weight" />
      </MemoryRouter>,
    );
    const current = within(phone.container).getByRole("link", { name: "Weight" });
    expect(current).toHaveAttribute("aria-current", "page");
    // The stop turns white through the link's own mark, which the layout moves at the tap.
    expect(current).toHaveAttribute("data-going");
    expect(current).toHaveClass("group");
    expect(current.querySelector('[data-part="dot"]')).toHaveClass("group-data-going:bg-accent");
    const other = within(phone.container).getByRole("link", { name: "Home" });
    expect(other).not.toHaveAttribute("aria-current");
    // Readable when inactive (6.1:1), not decoration-dim (decided 2026-10-06).
    expect(other).toHaveClass("text-muted");

    const desktop = render(
      <MemoryRouter initialEntries={["/weight"]}>
        <TrailHeader at="/weight" mapOpen={false} onMap={() => {}} onGo={() => {}} />
      </MemoryRouter>,
    );
    const desktopCurrent = within(desktop.container).getByRole("link", { name: "Weight" });
    expect(desktopCurrent).toHaveAttribute("aria-current", "page");
    expect(desktopCurrent).toHaveClass("group");
    expect(desktopCurrent.querySelector('[data-part="dot"]')).toHaveClass("group-data-going:bg-accent");
    const desktopOther = within(desktop.container).getByRole("link", { name: "Home" });
    expect(desktopOther).not.toHaveAttribute("aria-current");
    expect(desktopOther).toHaveClass("text-muted");
  });
});
