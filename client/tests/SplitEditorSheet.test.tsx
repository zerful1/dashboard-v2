import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Announcer } from "../src/components/ui/Announcer";
import { SplitEditorSheet } from "../src/features/gym/SplitEditorSheet";
import { DEFAULT_SPLIT, SPLIT_DAYS_MAX } from "@dashboard/shared";
import * as apiModule from "../src/lib/api";

vi.mock("@/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }),
}));

/** By path, per the house rule — GET and PUT share /api/split. */
function mockSplit(current: unknown) {
  return vi.spyOn(apiModule, "api").mockImplementation(async (path: string, options?: RequestInit) => {
    if (path === "/api/split") return options?.method === "PUT" ? JSON.parse(String(options.body)) : current;
    throw new Error(`unexpected ${path}`);
  });
}

function renderSheet(current: unknown = DEFAULT_SPLIT) {
  const spy = mockSplit(current);
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={qc}>
      <SplitEditorSheet open onClose={onClose} />
    </QueryClientProvider>,
  );
  return { onClose, spy };
}

afterEach(() => vi.restoreAllMocks());

describe("SplitEditorSheet", () => {
  it("seeds from the current split", async () => {
    renderSheet();
    // By label, not display value: DEFAULT_SPLIT maps Wednesday to Legs.
    await waitFor(() => expect(screen.getByLabelText("Name for day 1")).toHaveValue("Legs"));
  });

  it("stops at the most days the server takes", async () => {
    renderSheet();
    const add = await screen.findByRole("button", { name: "Add day" });
    const names = () => screen.getAllByLabelText(/^Name for day/);
    while (names().length < SPLIT_DAYS_MAX - 1) await userEvent.click(add);
    expect(add).toBeEnabled();
    await userEvent.click(add);
    expect(names()).toHaveLength(SPLIT_DAYS_MAX);
    expect(add).toBeDisabled();
  });

  it("renames a day in the draft without saving", async () => {
    renderSheet();
    const input = await screen.findByLabelText("Name for day 1");

    await userEvent.clear(input);
    await userEvent.type(input, "Leg Day");
    expect(screen.getByLabelText("Name for day 1")).toHaveValue("Leg Day");
  });

  it("blocks saving when a day has a blank name", async () => {
    renderSheet();
    const input = await screen.findByLabelText("Name for day 1");

    await userEvent.clear(input);
    expect(screen.getByRole("button", { name: /^save$/i })).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent("Every day needs a name");
  });

  it("trims labels on save", async () => {
    const { onClose, spy } = renderSheet();
    const input = await screen.findByLabelText("Name for day 1");

    await userEvent.clear(input);
    await userEvent.type(input, "  Leg Day  ");
    await userEvent.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => {
      const put = spy.mock.calls.find((c) => c[1]?.method === "PUT");
      expect(JSON.parse(String(put![1]!.body)).days[0].label).toBe("Leg Day");
    });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("draws a rest day as a hollow stop, and a training day as a filled one", async () => {
    renderSheet({ days: [{ day_type: 1, label: "Legs" }], week: [1, "rest", "rest", "rest", "rest", "rest", "rest"] });
    const monday = await screen.findByLabelText("Monday training day");
    const stop = () => monday.closest(".group")!.querySelector("[data-rest]")!;
    await userEvent.selectOptions(monday, "rest");
    expect(stop()).toHaveAttribute("data-rest", "true");
    expect(stop()).not.toHaveClass("bg-accent");
    await userEvent.selectOptions(monday, "1");
    expect(stop()).toHaveAttribute("data-rest", "false");
    expect(stop()).toHaveClass("bg-accent");
  });

  it("adds a day with the next free day_type", async () => {
    renderSheet();
    await screen.findByLabelText("Name for day 1");

    await userEvent.click(screen.getByRole("button", { name: /add day/i }));
    // DEFAULT_SPLIT tops out at 5, so the new one is 6.
    expect(screen.getByLabelText("Name for day 6")).toBeInTheDocument();
  });

  it("says which day was removed", async () => {
    render(<Announcer />);
    renderSheet();
    await userEvent.click(await screen.findByLabelText("Remove Pull"));
    expect(screen.queryByLabelText("Remove Pull")).toBeNull();
    await waitFor(() => expect(document.getElementById("announcer")).toHaveTextContent("Pull removed"));
  });

  it("refuses to remove the last remaining day", async () => {
    // Opened AFTER the split has loaded, as in the app; opening it earlier seeds the draft from DEFAULT_SPLIT.
    mockSplit({
      days: [{ day_type: 1, label: "Only" }],
      week: ["rest", "rest", "rest", "rest", "rest", "rest", "rest"],
    });
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const Wrapper = ({ open }: { open: boolean }) => (
      <QueryClientProvider client={qc}>
        <SplitEditorSheet open={open} onClose={vi.fn()} />
      </QueryClientProvider>
    );

    const { rerender } = render(<Wrapper open={false} />);
    await waitFor(() => expect(qc.getQueryData(["split", "u1"])).toBeDefined());

    rerender(<Wrapper open />);
    expect(await screen.findByLabelText("Remove Only")).toBeDisabled();
  });

  it("does not reseed the draft while open when the split query settles", async () => {
    // The seed is edge-triggered because saving invalidates the split query.
    renderSheet();
    const input = await screen.findByLabelText("Name for day 1");

    await userEvent.clear(input);
    await userEvent.type(input, "Mid-edit");

    // Let any in-flight query settle, then assert on the input itself.
    await waitFor(() => expect(screen.getByLabelText("Name for day 1")).toHaveValue("Mid-edit"));
  });
});

describe("SplitEditorSheet day names", () => {
  const loaded = async () => {
    const input = await screen.findByLabelText("Name for day 1");
    await waitFor(() => expect(input).toHaveValue("Legs"));
    return input;
  };

  it("stops a day name at 30 characters", async () => {
    renderSheet();
    const input = await loaded();
    await userEvent.clear(input);
    await userEvent.type(input, "Chest, shoulders and triceps day");
    expect(input).toHaveValue("Chest, shoulders and triceps d");
  });

  it("keeps the sheet and its edits when the save fails", async () => {
    const { onClose, spy } = renderSheet();
    const input = await loaded();
    spy.mockImplementation(async (_path: string, options?: RequestInit) => {
      if (options?.method === "PUT") throw new Error("no");
      return DEFAULT_SPLIT;
    });
    await userEvent.clear(input);
    await userEvent.type(input, "Leg Day");
    await userEvent.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => expect(spy.mock.calls.some((c) => c[1]?.method === "PUT")).toBe(true));
    await waitFor(() => expect(screen.getByRole("button", { name: /^save$/i })).toBeEnabled());
    expect(onClose).not.toHaveBeenCalled();
    expect(input).toHaveValue("Leg Day");
  });

  it("refuses two days with the same name", async () => {
    renderSheet();
    const input = await loaded();
    await userEvent.clear(input);
    await userEvent.type(input, "pull ");
    expect(screen.getByRole("button", { name: /^save$/i })).toBeDisabled();
    // Under each of the two, so it is in sight of the one being typed. It was under seven weekdays, off a phone's screen.
    expect(screen.getAllByRole("alert").map((a) => a.textContent)).toEqual(Array(2).fill("Another day has this name"));
    expect(input).toHaveAccessibleDescription("Another day has this name");
    expect(input).toBeInvalid();
  });
});
