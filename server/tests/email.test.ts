import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Nothing leaves this file: Resend itself is replaced.
const send = vi.hoisted(() => vi.fn());
vi.mock("resend", () => ({
  Resend: class {
    emails = { send };
  },
}));

const LINK = "https://example.com/reset-password?token=secret";
let sendPasswordResetEmail: typeof import("../src/services/email").sendPasswordResetEmail;
let logged: ReturnType<typeof vi.spyOn>;
beforeEach(async () => {
  // The setup has read the settings already, with no key in them.
  vi.stubEnv("RESEND_API_KEY", "re_a_key_for_no_one");
  vi.resetModules();
  ({ sendPasswordResetEmail } = await import("../src/services/email.js"));
  logged = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("a password reset email", () => {
  it("is sent with its link, and says nothing in the logs", async () => {
    send.mockResolvedValue({ data: { id: "1" }, error: null });
    await sendPasswordResetEmail("alice@example.com", LINK);
    expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ to: "alice@example.com", text: expect.stringContaining(LINK) as string }));
    expect(logged).not.toHaveBeenCalled();
  });

  // Resend answers with an error rather than throwing one, so nobody would know that no email went out.
  it("says in the logs when it is refused, without the address or the link", async () => {
    send.mockResolvedValue({ data: null, error: { name: "validation_error", message: "The domain is not verified" } });
    await sendPasswordResetEmail("alice@example.com", LINK);
    expect(logged.mock.calls).toEqual([["[email] a password reset was refused: validation_error, The domain is not verified"]]);
  });

  it("never fails the request, even with no answer at all", async () => {
    send.mockRejectedValue(new Error("fetch failed"));
    await expect(sendPasswordResetEmail("alice@example.com", LINK)).resolves.toBeUndefined();
    expect(logged).toHaveBeenCalledTimes(1);
  });
});
