import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { LoginPage } from "../src/pages/LoginPage";
import { AuthProvider } from "../src/auth/AuthProvider";
import * as apiModule from "../src/lib/api";
import { ApiError } from "../src/lib/api";

// AuthProvider clears the query cache on identity change, so it needs a QueryClientProvider above it.
function renderPage() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <AuthProvider>
          <LoginPage />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => vi.restoreAllMocks());

describe("LoginPage", () => {
  it("shows the API's message on bad credentials without inventing detail", async () => {
    const spy = vi.spyOn(apiModule, "api");
    spy.mockRejectedValueOnce(new ApiError(401, "Not authenticated")); // initial /me
    spy.mockRejectedValueOnce(new ApiError(401, "Invalid email or password"));

    renderPage();
    await waitFor(() => expect(screen.getByLabelText(/email/i)).toBeInTheDocument());

    await userEvent.type(screen.getByLabelText(/email/i), "a@b.com");
    await userEvent.type(screen.getByLabelText(/password/i), "wrong-password");
    await userEvent.click(screen.getByRole("button", { name: /sign in/i }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Invalid email or password");
    // Must not leak whether the account exists.
    expect(alert).not.toHaveTextContent(/no account|not found|unknown/i);
  });

  // "Could not sign in" read like a wrong password.
  it("says there is no signal", async () => {
    const spy = vi.spyOn(apiModule, "api");
    spy.mockRejectedValueOnce(new ApiError(401, "Not authenticated"));
    spy.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    renderPage();
    await userEvent.type(await screen.findByLabelText(/email/i), "a@b.com");
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await userEvent.type(screen.getByLabelText(/password/i), "password-1{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent(/^You're offline$/);
  });

  // It said "No answer from the server", which had just answered.
  it("says when the session didn't stick", async () => {
    const spy = vi.spyOn(apiModule, "api");
    spy.mockRejectedValueOnce(new ApiError(401, "Not authenticated"));
    spy.mockResolvedValueOnce(undefined);
    spy.mockRejectedValueOnce(new ApiError(401, "Not authenticated"));
    renderPage();
    await userEvent.type(await screen.findByLabelText(/email/i), "a@b.com");
    await userEvent.type(screen.getByLabelText(/password/i), "password-1{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("Signed in, but the session did not stick on this device.");
  });

  it("disables the button while the request is in flight", async () => {
    const spy = vi.spyOn(apiModule, "api");
    spy.mockRejectedValueOnce(new ApiError(401, "Not authenticated"));
    spy.mockImplementationOnce(() => new Promise(() => {})); // never resolves

    renderPage();
    await waitFor(() => expect(screen.getByLabelText(/email/i)).toBeInTheDocument());

    await userEvent.type(screen.getByLabelText(/email/i), "a@b.com");
    await userEvent.type(screen.getByLabelText(/password/i), "password-1");
    await userEvent.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /sign in/i })).toBeDisabled(),
    );
  });

  it("opens the demo from its button", async () => {
    let signedIn = false;
    const spy = vi.spyOn(apiModule, "api").mockImplementation(async (path: string, init?: RequestInit) => {
      if (path === "/api/auth/demo" && init?.method === "POST") {
        signedIn = true;
        return { id: "d", email: "demo@demo.invalid", demo: true } as never;
      }
      if (path === "/api/auth/me") {
        if (!signedIn) throw new ApiError(401, "Not authenticated");
        return { id: "d", email: "demo@demo.invalid", demo: true } as never;
      }
      throw new Error(`unexpected ${path}`);
    });
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Try the demo" }));
    await waitFor(() => expect(spy).toHaveBeenCalledWith("/api/auth/demo", expect.objectContaining({ method: "POST" })));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

// A page asked for while signed out, or left open until the session ended, was swapped for Home.
describe("LoginPage, once signed in", () => {
  const Where = () => <p>At {useLocation().pathname}</p>;

  async function signInFrom(from?: string) {
    // Nobody remembered from another test.
    localStorage.clear();
    let signedIn = false;
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
      if (path === "/api/auth/login") signedIn = true;
      if (!signedIn) throw new ApiError(401, "Not authenticated");
      return { id: "u1", email: "a@b.com" } as never;
    });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={[{ pathname: "/login", state: from ? { from } : null }]}>
          <AuthProvider>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="*" element={<Where />} />
            </Routes>
          </AuthProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await userEvent.type(await screen.findByLabelText("Email"), "a@b.com");
    await userEvent.type(screen.getByLabelText("Password"), "long-enough-password");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    return (await screen.findByText(/^At /)).textContent;
  }

  it("goes to the page they were sent away from", async () => {
    expect(await signInFrom("/weight")).toBe("At /weight");
  });

  it("goes Home from a plain visit, and after signing out in Settings", async () => {
    expect(await signInFrom()).toBe("At /");
    cleanup();
    expect(await signInFrom("/settings")).toBe("At /");
  });
});

// The project page is linked from here.
describe("LoginPage, the project page", () => {
  it("links to the project page", async () => {
    // Only the session check is called, and it says signed out.
    vi.spyOn(apiModule, "api").mockRejectedValue(new ApiError(401, "Not authenticated"));
    renderPage();
    expect(await screen.findByRole("link", { name: /^About this project/ })).toHaveAttribute("href", "/about");
  });
});

// Strangers get the demo and the project page; sign-ups are closed, so nothing offers an account.
describe("LoginPage, for a visitor", () => {
  const signedOut = () => vi.spyOn(apiModule, "api").mockRejectedValue(new ApiError(401, "Not authenticated"));

  it("makes the demo the one primary button, with sign-in as a plain underlined word", async () => {
    signedOut();
    renderPage();
    const demo = await screen.findByRole("button", { name: "Try the demo" });
    const signIn = screen.getByRole("button", { name: "Sign in" });
    expect(demo).toHaveClass("bg-accent");
    expect(signIn).not.toHaveClass("bg-accent");
    expect(signIn).toHaveClass("underline");
    expect(signIn).not.toHaveClass("border");
  });

  it("says sign-ups are by invite, and offers no account", async () => {
    signedOut();
    renderPage();
    expect(await screen.findByText("Sign-ups are by invite only.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /create/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /register|sign up/i })).toBeNull();
  });

  it("names the app in its heading and keeps the form findable as Sign in", async () => {
    signedOut();
    renderPage();
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Track your training, food and habits");
    expect(screen.getByRole("form", { name: "Sign in" })).toContainElement(screen.getByLabelText("Password"));
  });

  it("shows a failed demo under its own button, not in the form", async () => {
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
      if (path === "/api/auth/demo") throw new ApiError(503, "The demo is unavailable");
      throw new ApiError(401, "Not authenticated");
    });
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Try the demo" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("The demo is unavailable");
    expect(screen.getByRole("form", { name: "Sign in" })).not.toContainElement(alert);
  });
});

describe("LoginPage, an empty box", () => {
  async function open() {
    const spy = vi.spyOn(apiModule, "api").mockRejectedValue(new ApiError(401, "Not authenticated"));
    renderPage();
    const signIn = await screen.findByRole("button", { name: "Sign in" });
    // Every call but the session check is a sign-in that was sent.
    const sent = () => spy.mock.calls.filter(([path]) => path !== "/api/auth/me");
    return { spy, signIn, sent, email: screen.getByLabelText("Email"), password: screen.getByLabelText("Password") };
  }

  it("says what each empty box wants, sends nothing and goes to the first", async () => {
    const { signIn, sent, email, password } = await open();
    await userEvent.click(signIn);
    expect(email).toHaveAccessibleDescription("Enter your email address");
    expect(password).toHaveAccessibleDescription("Enter your password");
    expect(email).toHaveFocus();
    expect(sent()).toEqual([]);

    // Each box's words go once that box is typed in.
    await userEvent.type(email, "a@b.com");
    expect(email).not.toHaveAccessibleDescription();
    expect(password).toHaveAccessibleDescription("Enter your password");
    await userEvent.click(signIn);
    expect(password).toHaveFocus();
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(sent()).toEqual([]);
  });

  it("sends a short password to be checked like any other", async () => {
    const { signIn, sent, email, password } = await open();
    await userEvent.type(email, "a@b.com");
    await userEvent.type(password, "short");
    await userEvent.click(signIn);
    expect(sent()).toEqual([["/api/auth/login", expect.objectContaining({ body: JSON.stringify({ email: "a@b.com", password: "short" }) })]]);
  });

  it("puts what the server refuses in an address under its box", async () => {
    const { spy, signIn, email, password } = await open();
    spy.mockRejectedValueOnce(new ApiError(400, "Validation failed", "bad_request", { email: "Enter a valid email address" }));
    await userEvent.type(email, "nobody");
    await userEvent.type(password, "password-1");
    await userEvent.click(signIn);
    await waitFor(() => expect(email).toHaveAccessibleDescription("Enter a valid email address"));
    expect(email).toHaveFocus();
    expect(screen.queryByText("Validation failed")).toBeNull();
  });
});
