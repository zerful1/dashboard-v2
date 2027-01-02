import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState, type ReactNode } from "react";
import { Problem } from "../src/components/ui/Problem";
import { keepFocus } from "../src/lib/keepFocus";

/** A section that failed, and what it shows once it has loaded. */
function Page({ children }: { children: ReactNode }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <main>
      <button onClick={() => setLoaded(true)}>load</button>
      <section aria-label="Sets">{loaded ? children : <Problem onRetry={() => setLoaded(true)}>Couldn&apos;t load your sets</Problem>}</section>
    </main>
  );
}
const later = () => act(() => new Promise((done) => setTimeout(done, 20)));

describe("something that failed", () => {
  // As the app does, for every page.
  let stop: () => void;
  beforeEach(() => void (stop = keepFocus()));
  afterEach(() => stop());

  it("leaves the focus where it was once a retry loads, so Tab goes on from there", async () => {
    const user = userEvent.setup();
    render(<Page><button>Bench Press</button></Page>);
    screen.getByRole("button", { name: "Retry" }).focus();
    await user.keyboard("{Enter}");
    await vi.waitFor(() => expect(screen.getByRole("region", { name: "Sets" })).toHaveFocus());
    // Not something to press, so nothing is drawn round it.
    expect(screen.getByRole("region").style.outline).toMatch(/none/);
    await user.tab();
    expect(screen.getByRole("button", { name: "Bench Press" })).toHaveFocus();
  });

  // The halo over the land painted out a plain button's underline, and Retry looked like more of the message.
  it("underlines Retry the way the app's other words to press are", () => {
    render(<Problem onRetry={() => {}}>Couldn&apos;t load your sets</Problem>);
    expect(screen.getByRole("button", { name: "Retry" })).toHaveClass("inline-flex", "underline");
  });

  it("moves no focus when its button didn't have it", async () => {
    render(<Page><button>Bench Press</button></Page>);
    // As a tap does on an iPhone, which leaves the focus on the page.
    act(() => screen.getByRole("button", { name: "load" }).click());
    await later();
    expect(screen.getByRole("button", { name: "Bench Press" })).toBeInTheDocument();
    expect(document.body).toHaveFocus();
  });

  it("leaves it to what loaded, if that takes it", async () => {
    const user = userEvent.setup();
    render(<Page><input aria-label="Reps" autoFocus /></Page>);
    screen.getByRole("button", { name: "Retry" }).focus();
    await user.keyboard("{Enter}");
    await later();
    expect(screen.getByRole("textbox", { name: "Reps" })).toHaveFocus();
  });
});
