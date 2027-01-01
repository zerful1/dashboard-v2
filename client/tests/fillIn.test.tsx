import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { KeepRoom } from "../src/components/ui/KeepRoom";
import { Spinner } from "../src/components/ui/Spinner";

/** What the stylesheet hides inside a `fill-down`, asked of the page itself. */
const rule = /@utility fill-down \{\s*& (> [^{]+?) \{\s*visibility: hidden;/.exec(readFileSync("src/styles.css", "utf8"))![1]!;
const unseen = () => [...document.querySelectorAll(`.fill-down ${rule}`)].map((e) => e.textContent);

afterEach(() => vi.unstubAllGlobals());

describe("a page that fills in", () => {
  it("shows nothing below a part that is still waiting, and all of it once that part is in", () => {
    const page = (waiting: boolean) => (
      <div className="fill-down">
        <h1>Name</h1>
        <section>{waiting ? <Spinner label="Loading the week" /> : "the week"}</section>
        <section>records</section>
        <section>goals</section>
      </div>
    );
    const { rerender } = render(page(true));
    expect(unseen()).toEqual(["records", "goals"]);
    rerender(page(false));
    expect(unseen()).toEqual([]);
  });

  describe("another day or week", () => {
    /** jsdom lays nothing out: the block is `height` tall whenever it is measured. */
    function measured(height: number) {
      let tell = () => {};
      vi.stubGlobal(
        "ResizeObserver",
        class {
          constructor(cb: () => void) {
            tell = cb;
          }
          observe() {}
          disconnect() {}
        },
      );
      vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(height);
      return () => act(() => tell());
    }
    const page = (waiting: boolean, day = "Monday") => (
      <div className="fill-down">
        <KeepRoom waiting={waiting} label="Loading your day">
          <p>{day}</p>
        </KeepRoom>
        <p>the strip</p>
      </div>
    );
    const room = () => screen.getByText("the strip").previousElementSibling as HTMLElement;

    it("keeps the room the last one took, and what stands below it in sight", () => {
      const layOut = measured(311);
      const { rerender } = render(page(false));
      layOut();
      rerender(page(true, "Tuesday"));
      expect(screen.queryByText("Tuesday")).toBeNull();
      expect(screen.getByRole("status", { name: "Loading your day" })).toBeInTheDocument();
      expect(room().style.minHeight).toBe("311px");
      expect(unseen()).toEqual([]);
      rerender(page(false, "Tuesday"));
      expect(screen.getByText("Tuesday")).toBeInTheDocument();
      expect(room().style.minHeight).toBe("");
    });

    it("has no room to keep the first time, so the rest waits", () => {
      measured(311);
      render(page(true));
      expect(unseen()).toEqual(["the strip"]);
    });
  });
});
