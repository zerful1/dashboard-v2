import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toLocalISO } from "@dashboard/shared";
import * as apiModule from "../src/lib/api";
import { ApiError } from "../src/lib/api";
import { YourDataCard } from "../src/features/settings/YourDataCard";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
const refreshAuth = vi.hoisted(() => vi.fn());
vi.mock("@/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false, refreshAuth }),
}));

/** The card reads the summary query now, so it needs a client. */
const renderCard = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <YourDataCard />
    </QueryClientProvider>,
  );

const FILE = {
  format: "dashboard-export", version: 1, exported_at: "2026-10-04T12:00:00.000Z",
  account: { id: "u", email: "a@b.com", created_at: "2026-01-01T00:00:00+00:00" },
  tables: { body_weight: [{ date: "2026-10-01", weight_kg: 79.4 }] },
};

// jsdom has no URL.createObjectURL and a link's click() does not download.
let saved: { name: string; blob: Blob }[];
beforeEach(() => {
  saved = [];
  vi.mocked(toast.error).mockClear();
  const blobs = new Map<string, Blob>();
  URL.createObjectURL = vi.fn((b: Blob) => {
    const url = `blob:test/${blobs.size}`;
    blobs.set(url, b);
    return url;
  }) as never;
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    saved.push({ name: this.download, blob: blobs.get(this.getAttribute("href")!)! });
  });
});
afterEach(() => vi.restoreAllMocks());

/** Mocked by PATH, per CLAUDE.md. */
function mockApi(answer: () => Promise<unknown>) {
  vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
    if (path === "/api/export/summary") return { since: null, weighIns: 0, sessions: 0, foodDays: 0, habits: 0 } as never;
    if (path === "/api/export") return (await answer()) as never;
    throw new Error(`unexpected ${path}`);
  });
}

const read = (b: Blob) =>
  new Promise<string>((resolve) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.readAsText(b);
  });

describe("YourDataCard", () => {
  it("saves everything as one JSON file named with today's date", async () => {
    mockApi(async () => FILE);
    renderCard();
    await userEvent.click(screen.getByRole("button", { name: "Download my data" }));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]!.name).toBe(`dashboard-export-${toLocalISO()}.json`);
    expect(saved[0]!.blob.type).toBe("application/json");
    expect(JSON.parse(await read(saved[0]!.blob))).toEqual(FILE);
    expect(toast.error).not.toHaveBeenCalled();
  });

  // One line each while they fit, then more to a line, and always the same in every row, so rows can be compared.
  it.each([
    [{ weighIns: 41, sessions: 20, foodDays: 1, habits: 0 }, ["41 weigh-ins", "20 sessions", "1 day of food"], ["41", "20", undefined]],
    // One or two strokes make no ruler; three do.
    [{ weighIns: 400, sessions: 15, foodDays: 10, habits: 4 }, ["400 weigh-ins", "15 sessions", "10 days of food", "4 habits"], ["80", "3", undefined, undefined]],
    [{ weighIns: 100, sessions: 60, foodDays: 1200, habits: 0 }, ["100 weigh-ins", "60 sessions", "1,200 days of food"], ["5", "3", "60"]],
  ])("shows what is stored, with ticks on one scale: %j", async (stored, words, ticks) => {
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
      if (path === "/api/export/summary") return { since: null, ...stored } as never;
      throw new Error(`unexpected ${path}`);
    });
    renderCard();
    const rows = await screen.findAllByRole("listitem");
    expect(rows.map((li) => li.textContent)).toEqual(words);
    expect(rows.map((li) => li.querySelector("svg")?.getAttribute("data-ticks"))).toEqual(ticks);
    expect(screen.queryByText(/stored since/)).toBeNull();
  });

  it("opens the restore sheet from Restore…", async () => {
    mockApi(async () => FILE);
    renderCard();
    expect(screen.queryByRole("dialog", { name: "Restore from a download" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Restore…" }));
    expect(screen.getByRole("dialog", { name: "Restore from a download" })).toBeInTheDocument();
  });

  it("says so when the download fails, saves nothing, and can be tried again", async () => {
    mockApi(async () => {
      throw new ApiError(500, "boom");
    });
    renderCard();
    await userEvent.click(screen.getByRole("button", { name: "Download my data" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Couldn't download your data. Try again."));
    expect(saved).toHaveLength(0);
    await waitFor(() => expect(screen.getByRole("button", { name: "Download my data" })).toBeEnabled());
  });

  it("signs out instead of saying try again when the session has ended", async () => {
    refreshAuth.mockResolvedValue(null);
    mockApi(async () => {
      throw new ApiError(401, "Not authenticated");
    });
    renderCard();
    await userEvent.click(screen.getByRole("button", { name: "Download my data" }));
    await waitFor(() => expect(refreshAuth).toHaveBeenCalledOnce());
    await waitFor(() => expect(screen.getByRole("button", { name: "Download my data" })).toBeEnabled());
    expect(toast.error).not.toHaveBeenCalled();
  });
});
