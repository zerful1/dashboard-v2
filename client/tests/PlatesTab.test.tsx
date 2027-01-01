import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Announcer } from "../src/components/ui/Announcer";
import { PlatesTab } from "../src/features/gym/PlatesTab";

const type = async (label: string, value: string) => {
  const el = screen.getByLabelText(label);
  await userEvent.clear(el);
  await userEvent.type(el, value);
};
const plateChip = (kg: string) => screen.getByRole("button", { name: `${kg} kg plate` });

// The huge figure and its small "kg" are two elements; match the figure as it reads.
const figure = (text: string) => (_: string, el: Element | null) => el?.tagName === "P" && el.textContent === text;

beforeEach(() => localStorage.clear());

// Plus and minus said nothing, nor did the answer that changed far from them.
describe("Plates tab, read aloud", () => {
  const said = (words: string) => waitFor(() => expect(document.getElementById("announcer")).toHaveTextContent(words), { timeout: 2000 });

  it("says the weight and each side once the pressing has stopped", async () => {
    render(<><Announcer /><PlatesTab /></>);
    const put = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
    put("Machine starts at", "20");
    put("Total weight", "100");
    fireEvent.click(screen.getByRole("button", { name: "Total weight, more" }));
    expect(document.getElementById("announcer")).toBeEmptyDOMElement();
    await said("102.5 kg, 41.25 kg each side");
    put("Total weight", "101");
    await said("101 kg, 40 kg each side, closest 100 kg");
    put("Total weight", "10");
    await said("10 kg, less than the machine");
  });

  it("says both lifters", async () => {
    render(<><Announcer /><PlatesTab /></>);
    await userEvent.click(screen.getByRole("button", { name: "With a buddy" }));
    await type("You", "40");
    await type("Buddy", "60");
    await said("You 40 kg, 20 kg each side. Buddy 60 kg, 30 kg each side");
  });
});

describe("Plates tab, just me", () => {
  it("shows each side and the plates for a total over the machine", async () => {
    render(<PlatesTab />);
    await type("Machine starts at", "20");
    await type("Total weight", "75");
    expect(screen.getByText(figure("27.5 kg"))).toBeInTheDocument();
    expect(screen.getByText("55 kg of plates")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Each side: 25 kg and 2.5 kg" })).toBeInTheDocument();
  });

  it("nudges a weight by the step with + and -, from empty as 0, never below 0", async () => {
    render(<PlatesTab />);
    const start = screen.getByLabelText("Machine starts at");
    await userEvent.click(screen.getByRole("button", { name: "Machine starts at, more" }));
    expect(start).toHaveValue("2.5");
    await userEvent.click(screen.getByRole("button", { name: "Machine starts at, more" }));
    expect(start).toHaveValue("5");
    await userEvent.click(screen.getByRole("button", { name: "Machine starts at, less" }));
    await userEvent.click(screen.getByRole("button", { name: "Machine starts at, less" }));
    await userEvent.click(screen.getByRole("button", { name: "Machine starts at, less" }));
    expect(start).toHaveValue("0");
  });

  it("marks an empty box with a 0, without filling it in", () => {
    render(<PlatesTab />);
    for (const name of ["Machine starts at", "Total weight"]) {
      expect(screen.getByLabelText(name)).toHaveAttribute("placeholder", "0");
      expect(screen.getByLabelText(name)).toHaveValue("");
    }
  });

  it("steps from a decimal without float dust", async () => {
    render(<PlatesTab />);
    await type("Total weight", "77,5");
    await userEvent.click(screen.getByRole("button", { name: "Total weight, more" }));
    expect(screen.getByLabelText("Total weight")).toHaveValue("80");
    await userEvent.click(screen.getByRole("button", { name: "Total weight, less" }));
    await userEvent.click(screen.getByRole("button", { name: "Total weight, less" }));
    expect(screen.getByLabelText("Total weight")).toHaveValue("75");
  });

  it("loads only the plates switched on, says when it is off, and the step follows the smallest", async () => {
    render(<PlatesTab />);
    expect(plateChip("1.25")).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(plateChip("25"));
    await userEvent.click(plateChip("1.25"));
    expect(plateChip("25")).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(screen.getByRole("button", { name: "Machine starts at, more" }));
    expect(screen.getByLabelText("Machine starts at")).toHaveValue("5");
    await type("Machine starts at", "20");
    await type("Total weight", "76");
    expect(screen.getByText("Closest you can load: 75 kg, 1 kg under")).toHaveClass("text-caution");
    expect(screen.getByRole("img", { name: "Each side: 20 kg, 5 kg and 2.5 kg" })).toBeInTheDocument();
  });

  it("says over when the closest load is heavier than typed", async () => {
    render(<PlatesTab />);
    await userEvent.click(plateChip("25"));
    await userEvent.click(plateChip("20"));
    await userEvent.click(plateChip("15"));
    await userEvent.click(plateChip("10"));
    await userEvent.click(plateChip("2.5"));
    await userEvent.click(plateChip("1.25"));
    // only 5s are left: a side of 4.5 is nearest as 5
    await type("Machine starts at", "20");
    await type("Total weight", "29");
    expect(screen.getByText("Closest you can load: 30 kg, 1 kg over")).toBeInTheDocument();
  });

  it("will not switch off the last plate", async () => {
    render(<PlatesTab />);
    for (const p of ["25", "20", "15", "10", "5", "2.5"]) await userEvent.click(plateChip(p));
    await userEvent.click(plateChip("1.25"));
    expect(plateChip("1.25")).toHaveAttribute("aria-pressed", "true");
  });

  it("marks the last plate on as disabled, and only that one", async () => {
    render(<PlatesTab />);
    expect(plateChip("1.25")).not.toHaveAttribute("aria-disabled");
    for (const p of ["25", "20", "15", "10", "5", "2.5"]) await userEvent.click(plateChip(p));
    expect(plateChip("1.25")).toHaveAttribute("aria-disabled", "true");
    expect(plateChip("1.25")).not.toBeDisabled();
    expect(plateChip("25")).not.toHaveAttribute("aria-disabled");
    await userEvent.click(plateChip("25"));
    expect(plateChip("1.25")).not.toHaveAttribute("aria-disabled");
  });

  it("lists the plates in words under the drawing", async () => {
    render(<PlatesTab />);
    await type("Machine starts at", "20");
    await type("Total weight", "75");
    const chips = screen.getByRole("list", { name: "Plates each side" });
    expect(within(chips).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["25", "2.5"]);
  });

  it("counts plates of one size together in the words", async () => {
    render(<PlatesTab />);
    await type("Machine starts at", "20");
    await type("Total weight", "120");
    const words = screen.getByRole("list", { name: "Plates each side" });
    expect(within(words).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["2 × 25"]);
  });

  it("says so when the total is the machine, or less than it", async () => {
    render(<PlatesTab />);
    await type("Machine starts at", "20");
    await type("Total weight", "20");
    expect(screen.getByText("Just the machine")).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    await type("Total weight", "15");
    expect(screen.getByText("Less than the machine on its own")).toBeInTheDocument();
    expect(screen.queryByText("Just the machine")).not.toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it.each([
    ["empty total", "20", ""],
    ["not a number", "20", "abc"],
    ["negative", "20", "-5"],
    ["over 1000 kg", "20", "1001"],
  ])("gives no result and no error for %s", async (_n, start, total) => {
    render(<PlatesTab />);
    await type("Machine starts at", start);
    if (total) await type("Total weight", total);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.queryByText(/Just the machine|Less than the machine|Closest/)).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  // It shows a 0, so a total alone used to look finished and answer nothing.
  it("takes a machine left empty to start at the 0 it shows", async () => {
    render(<PlatesTab />);
    await type("Total weight", "75");
    expect(screen.getByLabelText("Machine starts at")).toHaveValue("");
    expect(screen.getByRole("img")).toHaveAccessibleName(/25/);
  });

  it("says the limit, quietly, when a weight is over 1000 kg", async () => {
    render(<PlatesTab />);
    await type("Machine starts at", "20");
    expect(screen.queryByText("Up to 1000 kg")).not.toBeInTheDocument();
    await type("Total weight", "1001");
    const note = screen.getByText("Up to 1000 kg");
    expect(note).toHaveClass("text-muted");
    expect(note).not.toHaveClass("text-negative");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await type("Total weight", "1000");
    expect(screen.queryByText("Up to 1000 kg")).not.toBeInTheDocument();
  });

  it("says the limit when the starting weight or a buddy's weight is over 1000 kg", async () => {
    render(<PlatesTab />);
    await type("Machine starts at", "1500");
    expect(screen.getByText("Up to 1000 kg")).toBeInTheDocument();
    await type("Machine starts at", "20");
    await toBuddy();
    await type("Buddy", "2000");
    expect(screen.getByText("Up to 1000 kg")).toBeInTheDocument();
  });

  it("still answers at exactly 1000 kg", async () => {
    render(<PlatesTab />);
    await type("Machine starts at", "0");
    await type("Total weight", "1000");
    expect(screen.getByText(figure("500 kg"))).toBeInTheDocument();
  });

  it("still owns up when the nearest load is no plates at all", async () => {
    render(<PlatesTab />);
    await type("Machine starts at", "20");
    await type("Total weight", "21");
    expect(screen.getByText("Just the machine")).toBeInTheDocument();
    expect(screen.getByText("Closest you can load: 20 kg, 1 kg under")).toBeInTheDocument();
  });
});

const toBuddy = () => userEvent.click(screen.getByRole("button", { name: "With a buddy" }));

// Half of a desktop's page was empty until a weight was typed.
describe("Plates tab on a desktop", () => {
  afterEach(() => vi.unstubAllGlobals());
  const desktop = (short: boolean) =>
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: short || !q.includes("height"), addEventListener() {}, removeEventListener() {} }));

  it("draws the bare sleeve until there is a weight, which a phone leaves out", async () => {
    const phone = render(<PlatesTab />);
    expect(screen.queryByRole("img")).toBeNull();
    phone.unmount();
    desktop(false);
    render(<PlatesTab />);
    expect(screen.getByRole("img", { name: "No plates" })).toBeInTheDocument();
    expect(screen.getByText("Each side")).toBeInTheDocument();
    await type("Total weight", "100");
    expect(screen.getByRole("img", { name: "Each side: 25 kg and 25 kg" })).toBeInTheDocument();
    expect(screen.getAllByText("Each side")).toHaveLength(1);
  });

  // Two at full size put the second lifter under the edge of a laptop's window.
  it("draws two sleeves smaller than one, and smaller still on a laptop", async () => {
    const tall = () => parseFloat(document.querySelector<HTMLElement>("[data-plate]")!.style.height);
    desktop(false);
    const big = render(<PlatesTab />);
    await type("Total weight", "50");
    const one = tall();
    await userEvent.click(screen.getByRole("button", { name: "With a buddy" }));
    await type("You", "50");
    const two = tall();
    big.unmount();
    desktop(true);
    render(<PlatesTab />);
    await type("You", "50");
    expect([two < one, tall() < two]).toEqual([true, true]);
  });
});

describe("Plates tab, with a buddy", () => {
  it("switches mode and swaps the fields", async () => {
    render(<PlatesTab />);
    expect(screen.getByRole("button", { name: "Just me" })).toHaveAttribute("aria-pressed", "true");
    await toBuddy();
    expect(screen.getByRole("button", { name: "With a buddy" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Just me" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByLabelText("You")).toBeInTheDocument();
    expect(screen.getByLabelText("Buddy")).toBeInTheDocument();
    expect(screen.queryByLabelText("Total weight")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Machine starts at")).toBeInTheDocument();
  });

  it("names the two toggle groups", async () => {
    render(<PlatesTab />);
    const mode = screen.getByRole("group", { name: "Mode" });
    expect(within(mode).getAllByRole("button").map((b) => b.textContent)).toEqual(["Just me", "With a buddy"]);
    const plates = screen.getByRole("group", { name: "Plates at your gym" });
    expect(within(plates).getAllByRole("button")).toHaveLength(7);
  });

  it("keeps the lighter lifter's plates on and shows what to swap", async () => {
    render(<PlatesTab />);
    await toBuddy();
    await type("Machine starts at", "20");
    await type("You", "75");
    await type("Buddy", "50");
    expect(screen.getByText("Buddy, solid")).toBeInTheDocument();
    expect(screen.getByText(figure("15 kg"))).toBeInTheDocument();
    expect(screen.getByText("You, solid and dashed")).toBeInTheDocument();
    expect(screen.getByText(figure("27.5 kg"))).toBeInTheDocument();
    expect(screen.getByText("Take off or add 10, 2.5 each side")).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "Each side: 15 kg stays on; 10 kg and 2.5 kg come on and off" }),
    ).toBeInTheDocument();
    // a sleeve each, the lighter lifter's first: the lighter one's plates are what stays on the heavier one's
    expect(screen.getAllByRole("img").map((i) => i.getAttribute("aria-label"))).toEqual([
      "Each side: 15 kg",
      "Each side: 15 kg stays on; 10 kg and 2.5 kg come on and off",
    ]);
    const labels = screen.getAllByText(/, solid/).map((e) => e.textContent);
    expect(labels).toEqual(["Buddy, solid", "You, solid and dashed"]);
  });

  it("puts whoever is lighter on the inside", async () => {
    render(<PlatesTab />);
    await toBuddy();
    await type("Machine starts at", "20");
    await type("You", "50");
    await type("Buddy", "75");
    expect(screen.getByText("You, solid")).toBeInTheDocument();
    expect(screen.getByText("Buddy, solid and dashed")).toBeInTheDocument();
    expect(screen.getByText("Take off or add 10, 2.5 each side")).toBeInTheDocument();
  });

  it("says nothing needs swapping at the same weight", async () => {
    render(<PlatesTab />);
    await toBuddy();
    await type("Machine starts at", "20");
    await type("You", "75");
    await type("Buddy", "75");
    expect(screen.getByText("Same weight, nothing to swap")).toBeInTheDocument();
    expect(screen.queryByText(/Take off or add/)).not.toBeInTheDocument();
    expect(screen.queryByText("To swap")).not.toBeInTheDocument();
  });

  it("owns up to a side it cannot load exactly, per person", async () => {
    render(<PlatesTab />);
    await userEvent.click(plateChip("25"));
    await userEvent.click(plateChip("1.25"));
    await toBuddy();
    await type("Machine starts at", "20");
    await type("You", "76");
    await type("Buddy", "50");
    expect(screen.getByText("Closest you can load: 75 kg, 1 kg under")).toBeInTheDocument();
  });

  it("keeps both figures when one is under the machine, and offers no swap", async () => {
    render(<PlatesTab />);
    await toBuddy();
    await type("Machine starts at", "20");
    await type("You", "75");
    await type("Buddy", "15");
    expect(screen.getByText("Less than the machine on its own")).toBeInTheDocument();
    expect(screen.getByText(figure("27.5 kg"))).toBeInTheDocument();
    // the field label and the figure label for each
    expect(screen.getAllByText("Buddy")).toHaveLength(2);
    expect(screen.getAllByText("You")).toHaveLength(2);
    expect(screen.queryByText("To swap")).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Each side: 25 kg and 2.5 kg" })).toBeInTheDocument();
  });

  it("says Just the machine, not 0 kg, for a lifter whose total is the machine", async () => {
    render(<PlatesTab />);
    await toBuddy();
    await type("Machine starts at", "20");
    await type("You", "20");
    await type("Buddy", "15");
    expect(screen.getByText("Just the machine")).toBeInTheDocument();
    expect(screen.queryByText(figure("0 kg"))).not.toBeInTheDocument();
    expect(screen.queryByText("To swap")).not.toBeInTheDocument();
  });

  it("drops solid and dashed from the labels when nothing is dashed", async () => {
    render(<PlatesTab />);
    await toBuddy();
    await type("Machine starts at", "20");
    await type("You", "75");
    await type("Buddy", "75");
    expect(screen.getByText("Same weight, nothing to swap")).toBeInTheDocument();
    expect(screen.queryByText(/solid/)).not.toBeInTheDocument();
    expect(screen.getAllByText("You")).toHaveLength(2);
    expect(screen.getAllByText("Buddy")).toHaveLength(2);
  });

  it("shows a dash for a lifter whose weight is not typed yet, and no swap", async () => {
    render(<PlatesTab />);
    await toBuddy();
    await type("Machine starts at", "20");
    await type("You", "75");
    expect(screen.getByText("—")).toBeInTheDocument();
    // Drawn on a desktop only: on a phone the bare sleeve would push the other lifter down.
    expect(screen.queryByRole("img", { name: "No plates" })).toBeNull();
    expect(screen.getByText(figure("27.5 kg"))).toBeInTheDocument();
    expect(screen.queryByText("To swap")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("Plates tab, remembered on the device", () => {
  afterEach(() => vi.restoreAllMocks());

  it("brings back the mode, starting weight and plates, but not the totals", async () => {
    const first = render(<PlatesTab />);
    await toBuddy();
    await type("Machine starts at", "20");
    await type("You", "75");
    await type("Buddy", "50");
    await userEvent.click(plateChip("25"));
    first.unmount();

    render(<PlatesTab />);
    expect(screen.getByRole("button", { name: "With a buddy" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Machine starts at")).toHaveValue("20");
    expect(plateChip("25")).toHaveAttribute("aria-pressed", "false");
    expect(plateChip("20")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("You")).toHaveValue("");
    expect(screen.getByLabelText("Buddy")).toHaveValue("");
  });

  it("remembers a starting weight typed with a comma", async () => {
    const first = render(<PlatesTab />);
    await type("Machine starts at", "77,5");
    first.unmount();
    render(<PlatesTab />);
    expect(screen.getByLabelText("Machine starts at")).toHaveValue("77,5");
  });

  it("does not remember the total for just me", async () => {
    const first = render(<PlatesTab />);
    await type("Total weight", "75");
    first.unmount();
    render(<PlatesTab />);
    expect(screen.getByLabelText("Total weight")).toHaveValue("");
  });

  it("starts from the defaults on a first visit", () => {
    render(<PlatesTab />);
    expect(screen.getByRole("button", { name: "Just me" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Machine starts at")).toHaveValue("");
    for (const p of ["25", "20", "15", "10", "5", "2.5", "1.25"]) {
      expect(plateChip(p)).toHaveAttribute("aria-pressed", "true");
    }
  });

  it.each([
    ["not json", "{not json"],
    ["a number", "42"],
    ["a string", '"x"'],
    ["wrong types", '{"plates":[7,"a"],"mode":"zzz","start":"abc"}'],
    ["no plates", '{"plates":[]}'],
  ])("falls back to the defaults when what is stored is %s", (_n, stored) => {
    localStorage.setItem("plates.prefs", stored);
    render(<PlatesTab />);
    expect(screen.getByRole("button", { name: "Just me" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Machine starts at")).toHaveValue("");
    for (const p of ["25", "20", "15", "10", "5", "2.5", "1.25"]) {
      expect(plateChip(p)).toHaveAttribute("aria-pressed", "true");
    }
  });

  it("keeps only standard sizes from storage", () => {
    localStorage.setItem("plates.prefs", '{"mode":"me","start":"20","plates":[7,20,5,0.3]}');
    render(<PlatesTab />);
    expect(screen.getByLabelText("Machine starts at")).toHaveValue("20");
    const on = ["20", "5"];
    for (const p of ["25", "20", "15", "10", "5", "2.5", "1.25"]) {
      expect(plateChip(p)).toHaveAttribute("aria-pressed", String(on.includes(p)));
    }
  });

  it("works when storage is blocked", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    render(<PlatesTab />);
    await type("Machine starts at", "20");
    await type("Total weight", "75");
    expect(screen.getByText(figure("27.5 kg"))).toBeInTheDocument();
  });
});


describe("Plates tab, a gap too small for the plates", () => {
  it("does not call two different weights the same", async () => {
    render(<PlatesTab />);
    await userEvent.click(plateChip("1.25"));
    await userEvent.click(plateChip("2.5"));
    await userEvent.click(screen.getByRole("button", { name: "With a buddy" }));
    await type("Machine starts at", "20");
    await type("You", "62.5");
    await type("Buddy", "60");
    expect(screen.getByText("Same plates for both, nothing to swap")).toBeInTheDocument();
    expect(screen.queryByText("Same weight, nothing to swap")).not.toBeInTheDocument();
  });
});
