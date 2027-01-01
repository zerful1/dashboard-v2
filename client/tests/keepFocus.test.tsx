import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { focusBack, takesFocus, wayBack } from "../src/lib/focusBack";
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
    document.querySelector("ul")!.innerHTML = "";
    await settled();
    expect(document.querySelector("ul")).toHaveFocus();
    expect(document.querySelector("ul")!.style.outline).toBe("none");
  });

  // On the whole list there was no ring to be seen, and the next Tab went to the top of it, wherever the row had been.
  it("gives it to the row that took a deleted one's place, with its ring, or to the one before it", async () => {
    const other = el("other").parentElement!;
    el("undo").remove();
    el("cross").focus();
    el("row").remove();
    await settled();
    expect(other).toHaveFocus();
    expect(other.style.outline).toBe("");
    await userEvent.tab();
    expect(el("other")).toHaveFocus();
    other.insertAdjacentHTML("beforebegin", `<li id="before"><button>Before</button></li>`);
    el("other").blur();
    el("other").focus();
    other.remove();
    await settled();
    expect(el("before")).toHaveFocus();
  });

  // A desktop takes the page that is left out of a box that stays, hidden.
  it.each(["hidden", "inert"])("passes over a box that is %s, which couldn't take it", async (off) => {
    el("cross").focus();
    el("row").toggleAttribute(off, true);
    el("cross").remove();
    await settled();
    expect(el("other").parentElement).toHaveFocus();
  });

  // Its time ran on under the keyboard: Undo went while it had the focus.
  it("holds a toast while the focus is in it, as a mouse over it does", () => {
    const seen: string[] = [];
    for (const type of ["mousemove", "mouseout"]) document.querySelector("section")!.addEventListener(type, () => seen.push(type));
    el("other").focus();
    expect(seen).toEqual([]);
    el("undo").focus();
    expect(seen).toEqual(["mousemove"]);
    el("other").focus();
    expect(seen).toEqual(["mousemove", "mouseout"]);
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
    expect(el("other").parentElement).toHaveFocus();
  });

  it("goes back past a toast's Undo to the place before it", async () => {
    el("cross").focus();
    el("undo").focus();
    el("row").remove();
    el("undo").remove();
    await settled();
    expect(el("other").parentElement).toHaveFocus();
  });
});

// A browser drops the focus of a button that greys out, as Save does while it saves: Tab then began again at the menu.
describe("keepFocus, when what has the focus greys out", () => {
  let stop: () => void;
  beforeEach(() => {
    document.body.innerHTML = `<form><input id="box"><button id="save">Save</button></form><h2 id="opened" tabindex="-1">Opened</h2>`;
    stop = keepFocus();
  });
  afterEach(() => {
    stop();
    document.body.innerHTML = "";
  });
  const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const grey = async (off: boolean) => {
    el<HTMLButtonElement>("save").disabled = off;
    await settled();
  };

  it("gives it to what the button is in, and back once it can be pressed again", async () => {
    el("save").focus();
    await grey(true);
    expect(document.querySelector("form")).toHaveFocus();
    await grey(false);
    expect(el("save")).toHaveFocus();
  });

  it("doesn't take it back from someone who has moved on, or pressed on nothing", async () => {
    el("save").focus();
    await grey(true);
    el("box").focus();
    await grey(false);
    expect(el("box")).toHaveFocus();
    el("save").focus();
    await grey(true);
    document.querySelector("form")!.blur();
    await grey(false);
    expect(document.body).toHaveFocus();
  });

  it("forgets the button once someone has moved on, though they end up back where it was put", async () => {
    el("save").focus();
    await grey(true);
    el("box").focus();
    await grey(false);
    el("box").remove();
    await settled();
    document.body.append("a row that comes in");
    await settled();
    expect(document.querySelector("form")).toHaveFocus();
  });

  it("leaves it alone when another button greys out", async () => {
    el("box").focus();
    await grey(true);
    expect(el("box")).toHaveFocus();
  });

  // Edit greys out or goes, and what it opened says its own name.
  it("lets what a button opened have it from there, but not from where someone put it", async () => {
    el("save").focus();
    await grey(true);
    takesFocus(el("opened"));
    expect(el("opened")).toHaveFocus();
    el("box").focus();
    takesFocus(el("opened"));
    expect(el("box")).toHaveFocus();
  });
});

// A record on Insights opens its lift on Gym. Closed, the focus went to the box round Insights, off the screen, and Tab on from there skipped Gym.
describe("focusBack, when the page it came from has been left", () => {
  afterEach(() => (document.body.innerHTML = ""));

  it("goes to the page now open", () => {
    document.body.innerHTML = `
      <main><div><div data-panel="/insights" inert><button id="record">Bench Press</button></div></div>
      <div><div data-panel="/gym"><div data-page id="gym"></div></div></div></main>`;
    const way = wayBack(document.getElementById("record"));
    focusBack(way);
    expect(document.getElementById("gym")).toHaveFocus();
    // Still on its own page, it goes back to what opened it.
    document.querySelector("[inert]")!.removeAttribute("inert");
    focusBack(way);
    expect(document.getElementById("record")).toHaveFocus();
  });

  // A page left is built afresh in its place on the strip, so the record pressed has gone by then.
  it("goes to the page now open when the one it came from has been built again", () => {
    document.body.innerHTML = `
      <main><div><div data-panel="/insights" inert><button id="record">Bench Press</button></div></div>
      <div><div data-panel="/gym"><div data-page id="gym"></div></div></div></main>`;
    const way = wayBack(document.getElementById("record"));
    document.getElementById("record")!.remove();
    focusBack(way);
    expect(document.getElementById("gym")).toHaveFocus();
  });
});

// A toast stands at the end of the page: its Undo was 44 presses of Tab away, and gone in eight seconds.
describe("keepFocus, when a toast has something to offer", () => {
  let stop: () => void;
  beforeEach(() => {
    document.body.innerHTML = `<button id="row">Row</button><button id="after">After</button><section data-sonner-toaster></section>`;
    stop = keepFocus();
  });
  afterEach(() => {
    stop();
    document.body.innerHTML = "";
  });
  const el = (id: string) => document.getElementById(id)!;
  const offer = (id: string) => document.querySelector("section")!.insertAdjacentHTML("beforeend", `<button id="${id}">Undo</button>`);

  it("takes the next Tab there, the one after back, and is passed by from then on", async () => {
    el("row").focus();
    offer("undo");
    await userEvent.tab();
    expect(el("undo")).toHaveFocus();
    await userEvent.tab();
    expect(el("row")).toHaveFocus();
    await userEvent.tab();
    expect(el("after")).toHaveFocus();
  });

  it("goes to each offer in turn, and to a new one", async () => {
    el("row").focus();
    offer("undo");
    offer("second");
    await userEvent.tab();
    await userEvent.tab();
    expect(el("second")).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(el("undo")).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(el("row")).toHaveFocus();
    offer("third");
    await userEvent.tab();
    expect(el("third")).toHaveFocus();
  });

  it("leaves Tab alone going back, with nothing on offer, and in an open sheet, which has its own way there", async () => {
    el("row").focus();
    await userEvent.tab();
    expect(el("after")).toHaveFocus();
    offer("undo");
    await userEvent.tab({ shift: true });
    expect(el("row")).toHaveFocus();
    offer("second");
    document.body.insertAdjacentHTML("beforeend", `<div role="dialog"></div>`);
    await userEvent.tab();
    expect(el("after")).toHaveFocus();
  });

  it("is within a screen reader's reach from an open sheet, which is modal again once it has gone", async () => {
    document.body.insertAdjacentHTML("beforeend", `<div role="dialog" aria-modal="true"></div>`);
    const sheet = document.querySelector("[role=dialog]");
    offer("undo");
    await waitFor(() => expect(sheet).toHaveAttribute("aria-modal", "false"));
    el("undo").remove();
    await waitFor(() => expect(sheet).toHaveAttribute("aria-modal", "true"));
  });
});
