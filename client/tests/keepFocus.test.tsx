import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { keepFocus } from "../src/lib/keepFocus";

/** Observers report once the current work is done. */
const settled = () => new Promise((done) => setTimeout(done));

describe("keepFocus, when what had the focus is taken off the page", () => {
  let stop: () => void;
  beforeEach(() => {
    document.body.innerHTML = `
      <ul><li id="row"><button id="cross">Delete</button></li><li><button id="other">Other</button></li></ul>
      <section data-sonner-toaster><button id="undo">Undo</button></section>`;
    stop = keepFocus();
  });
  afterEach(() => {
    stop();
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });
  const el = (id: string) => document.getElementById(id)!;

  it("gives it to the nearest thing around it that is still there", async () => {
    el("cross").focus();
    el("row").remove();
    await settled();
    expect(document.querySelector("ul")).toHaveFocus();
  });

  // A desktop takes the page that is left out of a box that stays, hidden.
  it.each(["hidden", "inert"])("passes over a box that is %s, which couldn't take it", async (off) => {
    el("cross").focus();
    el("row").toggleAttribute(off, true);
    el("cross").remove();
    await settled();
    expect(document.querySelector("ul")).toHaveFocus();
  });

  it("leaves a focus that went somewhere of its own", async () => {
    el("cross").focus();
    el("other").focus();
    el("row").remove();
    await settled();
    expect(el("other")).toHaveFocus();
  });

  it("doesn't bring it back once someone has left it", async () => {
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    el("cross").focus();
    el("cross").blur();
    await settled();
    el("row").remove();
    await settled();
    expect(document.body).toHaveFocus();
  });

  it("still does when only the window was left, for another app", async () => {
    vi.spyOn(document, "hasFocus").mockReturnValue(false);
    el("cross").focus();
    el("cross").blur();
    await settled();
    el("row").remove();
    await settled();
    expect(document.querySelector("ul")).toHaveFocus();
  });

  it("goes back past a toast's Undo to the place before it", async () => {
    el("cross").focus();
    el("undo").focus();
    el("row").remove();
    el("undo").remove();
    await settled();
    expect(document.querySelector("ul")).toHaveFocus();
  });
});
