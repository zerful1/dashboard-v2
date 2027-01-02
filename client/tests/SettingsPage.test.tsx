import { describe, it, expect, vi, afterEach } from "vitest";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { SettingsPage } from "../src/pages/SettingsPage";
import { AuthProvider } from "../src/auth/AuthProvider";
import { readSavedUser } from "../src/auth/savedUser";
import * as apiModule from "../src/lib/api";
import { ApiError } from "../src/lib/api";
import { pressEnter } from "./pressEnter";

/** As a person does: the list is whole once the box is opened. */
async function pickZone(zone: string) {
  const box = await screen.findByRole("combobox", { name: "Timezone" });
  await userEvent.click(box);
  await userEvent.selectOptions(box, zone);
}

function renderPage() {
  return render(
    <MemoryRouter>
    <QueryClientProvider
      client={
        new QueryClient({
          // No retries: the test is about the settled failure, and the app's own `retry: 1` would only slow it.
          defaultOptions: { queries: { retry: false } },
        })
      }
    >
      <AuthProvider>
        <SettingsPage />
      </AuthProvider>
    </QueryClientProvider>
    </MemoryRouter>,
  );
}

afterEach(() => vi.restoreAllMocks());

const PROFILE = {
  user_id: "1",
  timezone: "Europe/London",
  updated_at: "",
  height_cm: null,
  birth_year: null,
  sex: null,
  activity_level: null,
  map_body: null as string | null,
};

const SUMMARY = { since: "2026-06-24", weighIns: 108, sessions: 71, foodDays: 112, habits: 2 };

/** Serves the page, and captures the DELETE and PATCH it sends. Mocked by PATH, longest first. `slow` never answers a PATCH. */
function mockWithDelete(summary: unknown = SUMMARY, profile = PROFILE, { slow = false } = {}) {
  const calls: { path: string; init?: RequestInit }[] = [];
  let kept = profile;
  vi.spyOn(apiModule, "api").mockImplementation(async (path: string, init?: RequestInit) => {
    if (path === "/api/auth/me") return { id: "1", email: "a@b.com" } as never;
    if (path.startsWith("/api/export/summary")) return summary as never;
    if (path.startsWith("/api/split")) return { days: [{ day_type: 1, label: "Push" }], week: [1, 1, 1, 1, 1, "rest", "rest"] } as never;
    if (path.startsWith("/api/nutrition/targets")) return [] as never;
    if (path.startsWith("/api/goals")) return [] as never;
    if (path.startsWith("/api/habits")) return [] as never;
    if (path === "/api/auth/change-password") {
      calls.push({ path, init });
      return undefined as never;
    }
    if (path === "/api/profile" && init?.method === "PATCH") {
      calls.push({ path, init });
      if (slow) return new Promise(() => {}) as never;
      kept = { ...kept, ...JSON.parse(String(init.body)) };
      return kept as never;
    }
    if (path === "/api/profile" && (init?.method ?? "GET") === "GET") return kept as never;
    if (path === "/api/profile" && init?.method === "DELETE") {
      calls.push({ path, init });
      return undefined as never;
    }
    throw new Error(`unexpected ${init?.method ?? "GET"} ${path}`);
  });
  return calls;
}

/** Presses the red word and answers with the sheet it opens. */
async function openDelete() {
  await userEvent.click(await screen.findByRole("button", { name: "Delete account" }));
  return within(screen.getByRole("dialog", { name: "Delete account" }));
}

/** Waits out the sheet's exit. */
const closeSheet = async () => {
  await userEvent.click(screen.getByRole("button", { name: "Close" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
};

/** Makes the browser report `zone` as its own; a formatter given a zone is untouched. */
function deviceZone(zone: string) {
  const real = Intl.DateTimeFormat;
  vi.spyOn(Intl, "DateTimeFormat").mockImplementation(function (locale?: Intl.LocalesArgument, o?: Intl.DateTimeFormatOptions) {
    const f = new real(locale, { timeZone: zone, ...o });
    // Reported as named, as a browser may: Node would rename it to its canonical one.
    if (!o?.timeZone) f.resolvedOptions = () => ({ ...real.prototype.resolvedOptions.call(f), timeZone: zone });
    return f;
  } as typeof Intl.DateTimeFormat);
}

describe("SettingsPage account deletion", () => {
  it("keeps the delete button disabled until a password is typed", async () => {
    mockWithDelete();
    renderPage();
    const sheet = await openDelete();
    const button = sheet.getByRole("button", { name: "Delete account" });
    expect(button).toBeDisabled();

    await userEvent.type(screen.getByLabelText(/confirm with your password/i), "hunter2");
    expect(button).toBeEnabled();
  });

  it("sends the typed password with the delete request", async () => {
    const calls = mockWithDelete();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    renderPage();

    const sheet = await openDelete();
    await userEvent.type(screen.getByLabelText(/confirm with your password/i), "hunter2");
    await userEvent.click(sheet.getByRole("button", { name: "Delete account" }));
    expect(confirm).toHaveBeenCalledWith("Delete the account for a@b.com and all its data? This cannot be undone.");

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]!.init?.method).toBe("DELETE");
    expect(JSON.parse(String(calls[0]!.init?.body))).toEqual({ password: "hunter2" });
  });

  // The app opened again on the deleted account's data, and stayed on it until the server had answered.
  it("leaves nothing of the account on this device", async () => {
    mockWithDelete();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    renderPage();
    const sheet = await openDelete();
    expect(readSavedUser()?.email).toBe("a@b.com");
    await userEvent.type(screen.getByLabelText(/confirm with your password/i), "hunter2");
    await userEvent.click(sheet.getByRole("button", { name: "Delete account" }));
    await waitFor(() => expect(readSavedUser()).toBeNull());
  });

  it("asks on Enter too", async () => {
    const calls = mockWithDelete();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    renderPage();
    await openDelete();
    await userEvent.type(screen.getByLabelText(/confirm with your password/i), "hunter2{Enter}");
    expect(confirm).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(calls).toHaveLength(1));
  });

  it("sends nothing when the confirm is refused", async () => {
    const calls = mockWithDelete();
    vi.spyOn(window, "confirm").mockReturnValue(false);
    renderPage();
    const sheet = await openDelete();
    await userEvent.type(screen.getByLabelText(/confirm with your password/i), "hunter2");
    await userEvent.click(sheet.getByRole("button", { name: "Delete account" }));
    expect(calls).toHaveLength(0);
  });

  it("asks for no password until Delete account is pressed, and forgets it on Close", async () => {
    mockWithDelete();
    renderPage();
    const reveal = await screen.findByRole("button", { name: "Delete account" });
    expect(reveal).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByLabelText(/confirm with your password/i)).toBeNull();

    await userEvent.click(reveal);
    await userEvent.type(screen.getByLabelText(/confirm with your password/i), "hunter2");
    await closeSheet();
    expect(screen.queryByLabelText(/confirm with your password/i)).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "Delete account" }));
    expect(screen.getByLabelText(/confirm with your password/i)).toHaveValue("");
  });
});

describe("SettingsPage password", () => {
  it("shows the form only once Change password is pressed, and clears it on Close", async () => {
    mockWithDelete();
    renderPage();
    const reveal = await screen.findByRole("button", { name: "Change password" });
    expect(screen.queryByLabelText("Current password")).toBeNull();

    await userEvent.click(reveal);
    expect(screen.getByLabelText("Current password")).toHaveFocus();
    await userEvent.type(screen.getByLabelText("Current password"), "old-one");
    await userEvent.type(screen.getByLabelText("New password"), "a-new-password-1");
    await closeSheet();
    expect(screen.queryByLabelText("New password")).toBeNull();
    // Back on the word that opened it, so a keyboard user is not dropped at the top of the page.
    expect(screen.getByRole("button", { name: "Change password" })).toHaveFocus();

    await userEvent.click(screen.getByRole("button", { name: "Change password" }));
    expect(screen.getByLabelText("Current password")).toHaveValue("");
    expect(screen.getByLabelText("New password")).toHaveValue("");
  });

  it("sends both passwords, then closes the form", async () => {
    const calls = mockWithDelete();
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Change password" }));
    await userEvent.type(screen.getByLabelText("Current password"), "old-one");
    await userEvent.type(screen.getByLabelText("New password"), "a-new-password-1");
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Change password" }));
    await waitFor(() => expect(screen.queryByLabelText("New password")).toBeNull());
    const sent = calls.find((c) => c.path === "/api/auth/change-password")!;
    expect(JSON.parse(String(sent.init!.body))).toEqual({ currentPassword: "old-one", newPassword: "a-new-password-1" });
  });
});

// Each went by as a toast over the sheet, and nothing then said why the button had done nothing.
describe("SettingsPage, a password that is refused", () => {
  const fails = (at: string, err: Error) => {
    mockWithDelete();
    const answer = vi.mocked(apiModule.api).getMockImplementation()!;
    let down = true;
    vi.mocked(apiModule.api).mockImplementation(async (path: string, init?: RequestInit) => {
      if (path !== at || !init?.method || init.method === "GET" || !down) return answer(path, init);
      down = false;
      throw err;
    });
  };

  it("says so under the box, with the focus back in it, until it goes through", async () => {
    fails("/api/auth/change-password", new ApiError(401, "Current password is incorrect", "unauthorized"));
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Change password" }));
    const box = screen.getByLabelText("Current password");
    await userEvent.type(screen.getByLabelText("New password"), "a-new-password-1");
    await userEvent.type(box, "wrong");
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Change password" }));
    await waitFor(() => expect(box).toHaveAccessibleDescription("Current password is incorrect"));
    expect(box).toBeInvalid();
    expect(box).toHaveFocus();
    await userEvent.type(box, "right");
    pressEnter();
    await waitFor(() => expect(screen.queryByLabelText("New password")).toBeNull());
  });

  it("says it of an account to delete too, and forgets it on Close", async () => {
    fails("/api/profile", new ApiError(401, "Password is incorrect", "unauthorized"));
    vi.spyOn(window, "confirm").mockReturnValue(true);
    renderPage();
    await openDelete();
    const box = screen.getByLabelText(/confirm with your password/i);
    await userEvent.type(box, "wrong{Enter}");
    await waitFor(() => expect(box).toHaveAccessibleDescription("Password is incorrect"));
    expect(readSavedUser()?.email).toBe("a@b.com");
    await closeSheet();
    await openDelete();
    expect(screen.getByLabelText(/confirm with your password/i)).not.toBeInvalid();
  });

  it("doesn't blame the password when the request never got there", async () => {
    fails("/api/auth/change-password", new TypeError("Failed to fetch"));
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Change password" }));
    await userEvent.type(screen.getByLabelText("New password"), "a-new-password-1");
    await userEvent.type(screen.getByLabelText("Current password"), "right");
    pressEnter();
    expect(await screen.findByRole("alert")).toHaveTextContent("No answer from the server — may not have saved");
    expect(screen.getByLabelText("Current password")).not.toBeInvalid();
  });
});

describe("SettingsPage", () => {
  // Silent by construction: a settled-with-error v5 query has isLoading false and data undefined.
  it("renders an error with a retry, not a spinner, when the profile query fails", async () => {
    const spy = vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
      if (path === "/api/auth/me") return { id: "1", email: "a@b.com" };
      throw new ApiError(503, "Service Unavailable");
    });

    renderPage();

    const retry = await screen.findByRole("button", { name: "Retry" });
    // The same Problem as every page: its words, and a plain underlined retry.
    expect(screen.getByText("Couldn't load your profile")).toBeInTheDocument();
    expect(retry).toHaveClass("underline");
    expect(retry).not.toHaveClass("bg-accent");

    // Both halves matter: an error beside a permanent spinner would satisfy "an error is shown".
    expect(screen.queryByRole("status", { name: "Loading your profile" })).not.toBeInTheDocument();
    expect(retry).toBeInTheDocument();

    // And the retry is wired to a refetch rather than being decoration.
    const before = spy.mock.calls.filter((c) => c[0] === "/api/profile").length;
    await userEvent.click(retry);
    await waitFor(() =>
      expect(spy.mock.calls.filter((c) => c[0] === "/api/profile").length).toBeGreaterThan(before),
    );
  });
});

describe("SettingsPage data export", () => {
  it("offers the download above the account controls", async () => {
    mockWithDelete();
    renderPage();
    const download = await screen.findByRole("button", { name: "Download my data" });
    const signOut = screen.getByRole("button", { name: "Sign out" });
    expect(download.compareDocumentPosition(signOut) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("SettingsPage, redesigned", () => {
  it("is headed Settings, with its sections in order", async () => {
    mockWithDelete();
    renderPage();
    expect(await screen.findByRole("heading", { level: 1, name: "Settings" })).toBeInTheDocument();
    expect(screen.queryByText("Your account")).toBeNull();
    const names = ["Set on other pages", "Your data", "App", "Account"];
    const headings = names.map((name) => screen.getByRole("heading", { level: 2, name }));
    for (let i = 1; i < headings.length; i++) {
      expect(headings[i - 1]!.compareDocumentPosition(headings[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it("has no white action on the page, and one in the password sheet", async () => {
    mockWithDelete();
    const { container } = renderPage();
    await screen.findByRole("heading", { level: 1, name: "Settings" });
    const white = () => [...container.querySelectorAll("button.bg-accent, a.bg-accent")].map((b) => b.textContent);
    expect(white()).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "Delete account" }));
    expect(white()).toEqual([]);
    await closeSheet();
    await userEvent.click(screen.getByRole("button", { name: "Change password" }));
    expect(white()).toEqual(["Change password"]);
  });

  it("shows what is stored", async () => {
    mockWithDelete();
    renderPage();
    await screen.findByText("stored since 24 Jun 2026");
    const stored = within(screen.getByRole("heading", { level: 2, name: "Your data" }).parentElement!);
    expect(stored.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "108 weigh-ins",
      "71 sessions",
      "112 days of food",
      "2 habits",
    ]);
    // Browser pass: "21 / days of food" broke across lines. A count keeps its words.
    expect(stored.getByText("days of food")).toHaveClass("whitespace-nowrap");
  });

  it("says when nothing is logged yet", async () => {
    mockWithDelete({ since: null, weighIns: 0, sessions: 0, foodDays: 0, habits: 0 });
    renderPage();
    expect(await screen.findByText("Nothing logged yet")).toBeInTheDocument();
  });

  it("shows the email and the timezone under Account", async () => {
    const calls = mockWithDelete();
    renderPage();
    const tz = await screen.findByLabelText("Timezone");
    expect(screen.getByText("Used to keep times right when you copy a day of food.")).toBeInTheDocument();
    expect(screen.getByText("a@b.com")).toBeInTheDocument();
    expect(tz).toHaveValue("Europe/London");
    await pickZone("Europe/Warsaw");
    await waitFor(() => expect(calls.filter((c) => c.init?.method === "PATCH")).toHaveLength(1));
    expect(JSON.parse(String(calls.find((c) => c.init?.method === "PATCH")!.init!.body))).toEqual({ timezone: "Europe/Warsaw" });
  });

  // The browser's list names each zone once, and not always as it was saved.
  it("keeps a saved timezone the browser does not list", async () => {
    deviceZone("Europe/London");
    vi.spyOn(Intl, "supportedValuesOf").mockReturnValue(["Europe/London", "Europe/Warsaw"]);
    mockWithDelete(SUMMARY, { ...PROFILE, timezone: "Asia/Kolkata" });
    renderPage();
    const tz = await screen.findByLabelText("Timezone");
    expect(tz).toHaveValue("Asia/Kolkata");
    await userEvent.click(tz);
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Asia/Kolkata", "Europe/London", "Europe/Warsaw"]);
  });

  // Some 420 options, drawn with the page, took most of the tap that opens Settings.
  it("lists every timezone only once the page has been up a moment, or the box is reached by the keyboard", async () => {
    deviceZone("Europe/London");
    vi.spyOn(Intl, "supportedValuesOf").mockReturnValue(["Europe/London", "Europe/Warsaw"]);
    mockWithDelete();
    renderPage();
    const tz = await screen.findByLabelText("Timezone");
    expect(screen.getAllByRole("option")).toHaveLength(1);
    act(() => tz.focus());
    expect(screen.getAllByRole("option")).toHaveLength(2);
    cleanup();
    renderPage();
    await screen.findByLabelText("Timezone");
    expect(screen.getAllByRole("option")).toHaveLength(1);
    expect(await screen.findByRole("option", { name: "Europe/Warsaw" }, { timeout: 2000 })).toBeInTheDocument();
  });

  it("offers this device's timezone when it differs, and saves it", async () => {
    deviceZone("America/New_York");
    const calls = mockWithDelete();
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Use this device's: America/New York" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: /Use this device/ })).toBeNull());
    expect(screen.getByLabelText("Timezone")).toHaveValue("America/New_York");
    const patch = calls.find((c) => c.init?.method === "PATCH")!;
    expect(JSON.parse(String(patch.init!.body))).toEqual({ timezone: "America/New_York" });
  });

  it("does not offer the device's timezone when it is the saved one, by either of its names", async () => {
    deviceZone("Asia/Calcutta");
    mockWithDelete(SUMMARY, { ...PROFILE, timezone: "Asia/Kolkata" });
    renderPage();
    await screen.findByLabelText("Timezone");
    expect(screen.queryByRole("button", { name: /Use this device/ })).toBeNull();
  });

  it("draws the muscle map as a man until told otherwise, and shows the change before it is saved", async () => {
    const calls = mockWithDelete(SUMMARY, PROFILE, { slow: true });
    renderPage();
    const which = within(await screen.findByRole("group", { name: "Muscle map" }));
    const on = () => which.getAllByRole("button").filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.textContent);
    expect(on()).toEqual(["Male"]);
    await userEvent.click(which.getByRole("button", { name: "Female" }));
    expect(on()).toEqual(["Female"]);
    const patch = calls.find((c) => c.init?.method === "PATCH")!;
    expect(JSON.parse(String(patch.init!.body))).toEqual({ map_body: "female" });
  });

  it("keeps the timezone and the body apart: saving one leaves the other as it is on screen", async () => {
    mockWithDelete(SUMMARY, { ...PROFILE, map_body: "female" });
    renderPage();
    await pickZone("Europe/Warsaw");
    expect(screen.getByRole("button", { name: "Female" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "Male" }));
    expect(screen.getByRole("combobox")).toHaveValue("Europe/Warsaw");
  });

  it("shows both when one is changed while the other is still saving", async () => {
    mockWithDelete(SUMMARY, PROFILE, { slow: true });
    renderPage();
    await pickZone("Europe/Warsaw");
    await userEvent.click(screen.getByRole("button", { name: "Female" }));
    expect(screen.getByRole("button", { name: "Female" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("combobox")).toHaveValue("Europe/Warsaw");
  });

  it("no longer offers display name or units", async () => {
    mockWithDelete();
    renderPage();
    await screen.findByRole("heading", { level: 1, name: "Settings" });
    expect(screen.queryByLabelText("Display name")).toBeNull();
    expect(screen.queryByText("Units")).toBeNull();
  });
});

describe("SettingsPage, when the profile can't load", () => {
  afterEach(() => onlineManager.setOnline(true));

  function renderWith(qc: QueryClient) {
    render(
      <MemoryRouter>
        <QueryClientProvider client={qc}>
          <AuthProvider>
            <SettingsPage />
          </AuthProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );
  }
  const client = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const failProfile = (now: { down: boolean }) => {
    mockWithDelete();
    const answer = vi.mocked(apiModule.api).getMockImplementation()!;
    vi.mocked(apiModule.api).mockImplementation(async (path: string, init?: RequestInit) => {
      if (now.down && path === "/api/profile") throw new ApiError(500, "boom");
      return answer(path, init);
    });
  };

  it("says so with Retry, which asks again", async () => {
    const now = { down: true };
    failProfile(now);
    renderWith(client());
    expect(await screen.findByText("Couldn't load your profile")).toBeInTheDocument();
    // Neither of these needs it.
    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Download my data/ })).toBeInTheDocument();
    now.down = false;
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("combobox", { name: "Timezone" })).toBeInTheDocument();
  });

  it("says so with no signal and nothing saved, rather than loading for ever", async () => {
    failProfile({ down: false });
    onlineManager.setOnline(false);
    renderWith(client());
    expect(await screen.findByText("Couldn't load your profile")).toBeInTheDocument();
    expect(screen.queryByRole("status", { name: "Loading your profile" })).toBeNull();
  });

  it("keeps the page it has when a refresh fails", async () => {
    const now = { down: false };
    failProfile(now);
    const qc = client();
    renderWith(qc);
    await screen.findByRole("combobox", { name: "Timezone" });
    now.down = true;
    await act(() => qc.refetchQueries({ queryKey: ["profile"] }));
    await waitFor(() => expect(qc.getQueryState(["profile", "1"])?.status).toBe("error"));
    expect(screen.getByRole("combobox", { name: "Timezone" })).toBeInTheDocument();
    expect(screen.queryByText("Couldn't load your profile")).toBeNull();
  });
});
