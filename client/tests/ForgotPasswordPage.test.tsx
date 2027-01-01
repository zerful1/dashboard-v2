import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { ForgotPasswordPage } from "../src/pages/ForgotPasswordPage";
import * as apiModule from "../src/lib/api";
import { ApiError } from "../src/lib/api";

function renderPage() {
  return render(
    <MemoryRouter>
      <ForgotPasswordPage />
    </MemoryRouter>,
  );
}

async function submit(email: string) {
  await userEvent.type(screen.getByLabelText(/email/i), email);
  await userEvent.click(screen.getByRole("button", { name: /send reset link/i }));
}

afterEach(() => vi.restoreAllMocks());

// The endpoint returns 204 whether or not the account exists, so the UI must claim success either way.
describe("ForgotPasswordPage — enumeration defence", () => {
  it("shows the check-your-email confirmation when the request succeeds", async () => {
    vi.spyOn(apiModule, "api").mockResolvedValueOnce(undefined);

    renderPage();
    await submit("a@b.com");

    expect(await screen.findByRole("heading", { name: /check your email/i })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows the identical confirmation when the request rejects with a server error", async () => {
    vi.spyOn(apiModule, "api").mockRejectedValueOnce(new ApiError(500, "Internal Server Error"));

    renderPage();
    await submit("a@b.com");

    expect(await screen.findByRole("heading", { name: /check your email/i })).toBeInTheDocument();
    // No error banner or wording that implies whether the request succeeded or the account exists.
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText(/error|failed|wrong|try again/i)).not.toBeInTheDocument();
  });
});

// These say the same whatever the address, and "on its way" for a link nobody sent left them waiting for it.
describe("ForgotPasswordPage, a link that wasn't sent", () => {
  it.each([
    ["no answer", new TypeError("Failed to fetch"), "No answer from the server. Check your email before you try again."],
    ["a slow one", new ApiError(0, "Timed out", "timeout"), "Timed out. Check your email before you try again."],
    ["too many asked for", new ApiError(429, "Too many attempts. Try again in a few minutes.", "too_many_requests"), "Too many attempts. Try again in a few minutes."],
  ])("says so for %s, and keeps the address to try again", async (_, err, words) => {
    const spy = vi.spyOn(apiModule, "api").mockRejectedValueOnce(err).mockResolvedValue(undefined);
    renderPage();
    await submit("a@b.com");
    expect(await screen.findByRole("alert")).toHaveTextContent(words);
    expect(screen.queryByRole("heading", { name: "Check your email" })).toBeNull();
    expect(screen.getByLabelText("Email")).toHaveValue("a@b.com");

    await userEvent.click(screen.getByRole("button", { name: "Send reset link" }));
    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeInTheDocument();
    expect(spy).toHaveBeenCalledTimes(2);
  });
});

it("ForgotPasswordPage says nothing was sent with no signal", async () => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  vi.spyOn(apiModule, "api").mockRejectedValue(new TypeError("Failed to fetch"));
  renderPage();
  await submit("a@b.com");
  expect(await screen.findByRole("alert")).toHaveTextContent("You're offline. Nothing was sent.");
});

describe("ForgotPasswordPage, an address that isn't one", () => {
  it.each(["", "a", "a@", "@b.com"])("asks for one and sends nothing for '%s'", async (typed) => {
    const spy = vi.spyOn(apiModule, "api").mockResolvedValue(undefined);
    renderPage();
    const box = screen.getByLabelText("Email");
    if (typed) await userEvent.type(box, typed);
    await userEvent.click(screen.getByRole("button", { name: "Send reset link" }));
    expect(box).toHaveAccessibleDescription("Enter your email address");
    expect(box).toHaveFocus();
    expect(spy).not.toHaveBeenCalled();
    expect(screen.queryByRole("heading", { name: "Check your email" })).toBeNull();

    await userEvent.type(box, "x");
    expect(box).not.toHaveAccessibleDescription();
  });
});
