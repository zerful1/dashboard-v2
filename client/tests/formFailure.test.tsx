import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { toast } from "sonner";
import type { ReactNode } from "react";
import { ChangePassword } from "../src/features/settings/PasswordSheet";
import { TimeOffForm } from "../src/features/year/TimeOffForm";
import { createQueryClient } from "../src/lib/queryClient";
import * as apiModule from "../src/lib/api";
import { ApiError } from "../src/lib/api";
import { pressEnter } from "./pressEnter";

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }) }));
vi.mock("@/auth/AuthProvider", () => ({ useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }) }));

let answer: { done: (value: unknown) => void; fail: (err: Error) => void };
beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(apiModule, "api").mockImplementation((_path, init) =>
    (init?.method ?? "GET") === "GET" ? Promise.resolve([] as never) : new Promise((done, fail) => (answer = { done: done as never, fail })));
});
afterEach(() => vi.restoreAllMocks());

const show = (ui: ReactNode) => {
  const client = createQueryClient();
  return render(ui, { wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> });
};
/** Sends each form, and closes it as a person would. */
const FORMS: [string, () => Promise<() => Promise<void>>][] = [
  ["a new password", async () => {
    show(<ChangePassword />);
    await userEvent.click(screen.getByRole("button", { name: "Change password" }));
    await userEvent.type(screen.getByLabelText("Current password"), "right");
    await userEvent.type(screen.getByLabelText("New password"), "a-new-password-1");
    pressEnter();
    return () => userEvent.click(screen.getByRole("button", { name: "Close" }));
  }],
  ["time off", async () => {
    const { unmount } = show(<TimeOffForm date="2026-08-24" off={null} wide onClose={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    return async () => unmount();
  }],
];

describe("a form's own failure", () => {
  it.each(FORMS)("is said in it, and only there, while it is open: %s", async (_name, send) => {
    await send();
    await waitFor(() => expect(answer).toBeDefined());
    act(() => answer.fail(new ApiError(500, "boom")));
    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong — not saved");
    expect(toast.error).not.toHaveBeenCalled();
  });

  // On a slow signal the sheet was closed before the answer, and nobody was told it hadn't saved.
  it.each(FORMS)("is a toast once it is closed: %s", async (_name, send) => {
    const close = await send();
    await close();
    act(() => answer.fail(new ApiError(500, "boom")));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Something went wrong — not saved"));
  });

  it("can't be sent again from a sheet opened while the first is on its way", async () => {
    const close = await FORMS[0]![1]();
    await close();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await userEvent.click(screen.getByRole("button", { name: "Change password" }));
    const form = within(screen.getByRole("dialog"));
    await userEvent.type(form.getByLabelText("Current password"), "right");
    await userEvent.type(form.getByLabelText("New password"), "a-new-password-1");
    expect(form.getByRole("button", { name: "Change password" })).toBeDisabled();
  });

  it("isn't the only news a closed form gives: time off that saved says so too", async () => {
    const close = await FORMS[1]![1]();
    await close();
    act(() => answer.done({ id: "o1", user_id: "u1", start_date: "2026-08-24", end_date: "2026-08-24", reason: null }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Time off saved"));
  });
});
