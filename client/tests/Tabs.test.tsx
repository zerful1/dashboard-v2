import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Tabs } from "../src/components/ui/Tabs";

const TABS = [
  { id: "search", label: "Search" },
  { id: "recent", label: "Recent" },
] as const;

describe("Tabs", () => {
  it("marks the chosen tab selected, and only that one", () => {
    render(<Tabs tabs={TABS} value="recent" onChange={() => {}} />);
    expect(screen.getByRole("tablist")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Recent" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Search" })).toHaveAttribute("aria-selected", "false");
  });

  it("selects nothing while the value is still being decided", () => {
    render(<Tabs tabs={TABS} value={null} onChange={() => {}} />);
    for (const tab of screen.getAllByRole("tab")) expect(tab).toHaveAttribute("aria-selected", "false");
  });

  it("reports the tab that was clicked", async () => {
    const onChange = vi.fn();
    render(<Tabs tabs={TABS} value="recent" onChange={onChange} />);
    await userEvent.click(screen.getByRole("tab", { name: "Search" }));
    expect(onChange).toHaveBeenCalledWith("search");
  });

  const THREE = [...TABS, { id: "scan", label: "Scan" }] as const;
  const named = (name: string) => screen.getByRole("tab", { name });

  it("is one stop for Tab, and the arrows go along it, round the ends", async () => {
    const onChange = vi.fn();
    render(<><Tabs tabs={THREE} value="recent" onChange={onChange} /><button>After</button></>);
    await userEvent.tab();
    expect(named("Recent")).toHaveFocus();
    for (const [key, at] of [["ArrowRight", "Scan"], ["ArrowRight", "Search"], ["ArrowLeft", "Scan"], ["Home", "Search"], ["End", "Scan"]] as const) {
      await userEvent.keyboard(`{${key}}`);
      expect(named(at)).toHaveFocus();
    }
    // Only moved along: some tabs ask the server, and Fly takes off.
    expect(onChange).not.toHaveBeenCalled();
    await userEvent.keyboard("{Enter}");
    expect(onChange).toHaveBeenCalledWith("scan");
    await userEvent.tab();
    expect(screen.getByText("After")).toHaveFocus();
  });

  it("can be reached while nothing is open yet", async () => {
    render(<Tabs tabs={THREE} value={null} onChange={() => {}} />);
    await userEvent.tab();
    expect(named("Search")).toHaveFocus();
  });

  // Alt and Left is the browser's Back.
  it("leaves a key held with Alt, Ctrl or Command to the browser", () => {
    render(<Tabs tabs={THREE} value="recent" onChange={() => {}} />);
    named("Recent").focus();
    for (const held of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }]) {
      expect(fireEvent.keyDown(named("Recent"), { key: "ArrowLeft", ...held })).toBe(true);
      expect(named("Recent")).toHaveFocus();
    }
    // The positive complement: alone, the key is the tabs'.
    expect(fireEvent.keyDown(named("Recent"), { key: "ArrowLeft" })).toBe(false);
    expect(named("Search")).toHaveFocus();
  });
});
