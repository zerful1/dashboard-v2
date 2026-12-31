import { describe, it, expect, vi, afterEach, onTestFinished } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState, type ReactNode } from "react";
import { Sheet } from "../src/components/ui/Sheet";

/** The sheet declares aria-modal, so focus must move into it, Tab must stay inside. */

function Harness({ children }: { children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button onClick={() => setOpen(true)}>open</button>
      <button>behind</button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Edit weight">
        {children ?? (
          <>
            <input aria-label="first" />
            <button>middle</button>
            <button>last</button>
          </>
        )}
      </Sheet>
    </div>
  );
}

const dialog = () => screen.getByRole("dialog", { name: "Edit weight" });
// The sheet's own button, always the last Tab stop.
const closeButton = () => screen.getByRole("button", { name: "Close" });

describe("Sheet focus", () => {
  it("moves focus into the sheet on opening, onto the sheet and not its first field", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByText("open"));

    // The sheet itself: focusing the input would raise a phone's keyboard.
    expect(dialog()).toHaveFocus();
    expect(screen.getByLabelText("first")).not.toHaveFocus();
  });

  it("leaves focus with a child that asked for it", async () => {
    const user = userEvent.setup();
    render(
      <Harness>
        <input aria-label="name" autoFocus />
      </Harness>,
    );
    await user.click(screen.getByText("open"));

    expect(screen.getByLabelText("name")).toHaveFocus();
  });

  it("keeps Tab inside the sheet, in both directions", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByText("open"));

    await user.tab();
    expect(screen.getByLabelText("first")).toHaveFocus();
    await user.tab();
    await user.tab();
    expect(screen.getByText("last")).toHaveFocus();
    // Close comes after the fields, so it is the stop Tab reaches next.
    await user.tab();
    expect(closeButton()).toHaveFocus();
    // Past the end: round to the start, never out to "behind".
    await user.tab();
    expect(screen.getByLabelText("first")).toHaveFocus();
    // And backwards from the start to the end.
    await user.tab({ shift: true });
    expect(closeButton()).toHaveFocus();
    expect(screen.getByText("behind")).not.toHaveFocus();
  });

  it("lets Tab reach what a toast over the sheet offers", async () => {
    const user = userEvent.setup();
    render(
      <>
        <Harness />
        <ol data-sonner-toaster tabIndex={-1}>
          <li><button>Undo</button></li>
        </ol>
      </>,
    );
    await user.click(screen.getByText("open"));
    screen.getByRole("list").focus();
    await user.tab();
    expect(screen.getByText("Undo")).toHaveFocus();
    // Alt+T is a shortcut few know: Tab alone gets there too, after Close, and on round to the sheet.
    await user.tab();
    expect(screen.getByLabelText("first")).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByText("Undo")).toHaveFocus();
    await user.tab({ shift: true });
    expect(closeButton()).toHaveFocus();
    await user.tab();
    expect(screen.getByText("Undo")).toHaveFocus();
  });

  it("holds focus on a sheet with only Close to tab to", async () => {
    const user = userEvent.setup();
    render(
      <Harness>
        <p>Nothing to press.</p>
      </Harness>,
    );
    await user.click(screen.getByText("open"));

    await user.tab();
    expect(closeButton()).toHaveFocus();

    // Close is both the first and the last stop, so Tab stays on it.
    await user.tab();
    expect(closeButton()).toHaveFocus();
    await user.tab({ shift: true });
    expect(closeButton()).toHaveFocus();
  });

  it("gives focus back to what opened it on closing", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByText("open"));
    expect(dialog()).toHaveFocus();

    await user.keyboard("{Escape}");

    await waitFor(() => expect(screen.getByText("open")).toHaveFocus());
  });

  it("gives focus back to the opener when a child took focus with autoFocus", async () => {
    const user = userEvent.setup();
    render(
      <Harness>
        <input aria-label="name" autoFocus />
      </Harness>,
    );
    await user.click(screen.getByText("open"));
    expect(screen.getByLabelText("name")).toHaveFocus();

    await user.keyboard("{Escape}");

    await waitFor(() => expect(screen.getByText("open")).toHaveFocus());
  });

  it("gives focus back to the button pressed when nothing had focus", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    // Safari leaves focus on the page after a click, so only the press records the opener.
    expect(document.activeElement).toBe(document.body);
    fireEvent.pointerDown(screen.getByText("open"));
    fireEvent.click(screen.getByText("open"));
    expect(dialog()).toHaveFocus();

    await user.keyboard("{Escape}");

    await waitFor(() => expect(screen.getByText("open")).toHaveFocus());
  });

  // A row deleted, or moved off the list it was in, by the very sheet it opened.
  // A toast gives the focus back to what had it, a row in the sheet that was closing, and it went with the row.
  it("takes no focus while it is closing, and does again once it is open", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByText("open"));
    const closing = dialog();
    expect(closing).not.toHaveAttribute("inert");
    await user.click(closeButton());
    expect(closing).toBeInTheDocument();
    expect(closing).toHaveAttribute("inert");
    await user.click(screen.getByText("open"));
    expect(dialog()).not.toHaveAttribute("inert");
    expect(dialog()).toHaveFocus();
  });

  it("gives focus to what the opener was in when the opener has gone", async () => {
    const user = userEvent.setup();
    function List() {
      const [open, setOpen] = useState(false);
      const [rows, setRows] = useState(["bench", "squat"]);
      return (
        <section aria-label="lifts">
          <ul>
            {rows.map((r) => (
              <li key={r}>
                <button onClick={() => setOpen(true)}>{r}</button>
              </li>
            ))}
          </ul>
          <Sheet open={open} onClose={() => setOpen(false)} title="Edit weight">
            <button onClick={() => { setRows(["squat"]); setOpen(false); }}>delete</button>
          </Sheet>
        </section>
      );
    }
    render(<List />);
    await user.click(screen.getByText("bench"));
    await user.click(screen.getByText("delete"));
    expect(screen.getByRole("list")).toHaveFocus();
    // It can't be pressed, so nothing is drawn round it.
    expect(screen.getByRole("list").style.outline).toBe("none");
    // Tab goes on from there.
    await user.tab();
    expect(screen.getByText("squat")).toHaveFocus();
  });

  // Copy day's meals are one stop between them: with the rest counted, Tab left the sheet for the page behind it.
  it("doesn't take a button the arrows reach for the end of the sheet", async () => {
    const user = userEvent.setup();
    render(
      <Harness>
        <button tabIndex={-1}>breakfast</button>
        <button>lunch</button>
      </Harness>,
    );
    await user.click(screen.getByText("open"));
    await user.tab();
    expect(screen.getByText("lunch")).toHaveFocus();
    await user.tab({ shift: true });
    expect(closeButton()).toHaveFocus();
  });

  it("does not trap Tab on a hidden last stop", async () => {
    const user = userEvent.setup();
    render(
      <Harness>
        <input aria-label="first" />
        <button>last</button>
        <button hidden>ghost</button>
      </Harness>,
    );
    await user.click(screen.getByText("open"));
    await user.tab();
    await user.tab();
    expect(screen.getByText("last")).toHaveFocus();

    // The hidden button is skipped: Close is the real end, so Tab wraps from it to the start.
    await user.tab();
    expect(closeButton()).toHaveFocus();
    await user.tab();
    expect(screen.getByLabelText("first")).toHaveFocus();
    await user.tab({ shift: true });
    expect(closeButton()).toHaveFocus();
  });
});

// The row a sheet is about is often let go of as it closes, and the words in it went before the sheet had.
describe("Sheet, on its way out", () => {
  function Editor() {
    const [row, setRow] = useState<string | null>("Bench");
    return (
      <Sheet open={row !== null} onClose={() => setRow(null)} title={row ?? ""}>
        {row && <p>{row} is being edited</p>}
      </Sheet>
    );
  }

  it("keeps what it held until it has gone", async () => {
    render(<Editor />);
    fireEvent.click(closeButton());
    const sheet = screen.getByRole("dialog", { name: "Bench", hidden: true });
    expect(sheet).toHaveTextContent("Bench is being edited");
    expect(sheet).toHaveAttribute("data-closing");
    await waitFor(() => expect(sheet).not.toBeInTheDocument());
  });

  it("goes at once where motion is reduced", async () => {
    vi.stubGlobal("matchMedia", (query: string) => Object.assign(new EventTarget(), { matches: query.includes("reduced-motion") }));
    onTestFinished(() => void vi.unstubAllGlobals());
    render(<Editor />);
    fireEvent.click(closeButton());
    await act(() => new Promise((done) => setTimeout(done, 20)));
    expect(screen.queryByRole("dialog", { hidden: true })).toBeNull();
  });
});

// Save and Close stand at the foot of the sheet, right over the menu: a double tap on either opened another page.
describe("a double tap that closes the sheet", () => {
  it("presses nothing on the page behind", () => {
    render(<Harness />);
    fireEvent.click(screen.getByText("open"));
    const at = { clientX: 50, clientY: 740, detail: 1 };
    fireEvent.pointerDown(closeButton(), at);
    fireEvent.click(closeButton(), at);
    const behind = screen.getByText("behind");
    const pressed = vi.fn();
    behind.addEventListener("click", pressed);
    fireEvent.click(behind, { ...at, detail: 2 });
    expect(pressed).not.toHaveBeenCalled();
    fireEvent.click(behind, { ...at, clientX: 300 });
    expect(pressed).toHaveBeenCalledTimes(1);
  });
});

describe("Sheet height", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("ignores a pinch zoom but follows the keyboard", async () => {
    const vv = Object.assign(new EventTarget(), { height: 844, scale: 1 });
    vi.stubGlobal("visualViewport", vv);
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByText("open"));
    const seen = () => dialog().style.getPropertyValue("--seen");
    const resize = (height: number, scale: number) => {
      Object.assign(vv, { height, scale });
      vv.dispatchEvent(new Event("resize"));
    };

    expect(seen()).toBe("844px");
    resize(422, 2);
    expect(seen()).toBe("844px");
    resize(500, 1);
    expect(seen()).toBe("500px");
    resize(250, 2);
    expect(seen()).toBe("500px");
  });
});
