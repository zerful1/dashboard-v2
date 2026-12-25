import { Router } from "express";
import { z } from "zod";
import { validate } from "../middleware/validate";
import { requireAuth } from "../middleware/requireAuth";
import { hashPassword, verifyPassword, DUMMY_HASH } from "../services/password";
import {
  createUserWithProfile,
  findUserByEmail,
  findUserById,
  findUserByIdWithPassword,
  updatePasswordHash,
} from "../repositories/users";
import { createResetToken, consumeResetToken } from "../repositories/passwordResets";
import { sendPasswordResetEmail } from "../services/email";
import { Unauthorized, BadRequest, Conflict, Forbidden } from "../errors";
import { config } from "../config";
import { signupAllowed, type SignupPolicy } from "../signups";
import { PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH, todayISO } from "@dashboard/shared";
import { DEMO_SESSION_MS, findOrCreateDemoUser, isDemoEmail } from "../demo/account";
import { refreshDemoIfStale, DEMO_TIMEZONE } from "../demo/refresh";
import { route } from "./route";

export const authRouter = Router();

/** Messages are spelled out, not zod's defaults; the KEYS are the contract (`details` keys by path). */
const emailField = z
  .string()
  .email("Enter a valid email address")
  .max(254, "Email must be 254 characters or fewer");

const passwordField = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters`)
  .max(PASSWORD_MAX_LENGTH, `Password must be ${PASSWORD_MAX_LENGTH} characters or fewer`);

const credentials = z.object({
  email: emailField,
  password: passwordField,
});

// Not `passwordField`: sign-in checks a password, so a rule for new ones would answer before the check does.
const loginBody = z.object({ email: emailField, password: z.string().min(1).max(PASSWORD_MAX_LENGTH) });

/** Promise wrapper around session.regenerate, which is callback-only. */
function regenerate(req: import("express").Request): Promise<void> {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => (err ? reject(err) : resolve()));
  });
}

authRouter.post("/register", validate({ body: credentials }), route(async (req, res) => {
  const { email, password } = req.body as z.infer<typeof credentials>;

  // Before hashing and the database; a plain 403 shows allowlist membership, fine: only a demo address.
  if (!signupAllowed(req.app.locals.signupPolicy as SignupPolicy, email)) throw new Forbidden("Sign-ups are closed");
  if (isDemoEmail(email)) throw new Conflict("An account with that email already exists");

  const passwordHash = await hashPassword(password);
  const user = await createUserWithProfile(email, passwordHash).catch((err: unknown) => {
    // Deliberately vague: confirming the email is taken would make signup an account-enumeration oracle.
    throw err instanceof Conflict ? new BadRequest("Could not create that account") : err;
  });

  // Same fixation defence as login: a planted session id must not survive the account's creation.
  await regenerate(req);
  req.session.userId = user.id;

  res.status(201).json({ id: user.id, email: user.email });
}));

authRouter.post("/login", validate({ body: loginBody }), route(async (req, res) => {
  const { email, password } = req.body as z.infer<typeof loginBody>;
  // The demo is reachable only through /demo, so here it is an unknown address, dummy hash and all.
  const user = isDemoEmail(email) ? null : await findUserByEmail(email);

  // Always hash, even for an unknown email, or response time reveals whether the account exists.
  const ok = await verifyPassword(user?.password_hash ?? DUMMY_HASH, password);
  if (!user || !ok) throw new Unauthorized("Invalid email or password");

  await regenerate(req);
  req.session.userId = user.id;

  res.json({ id: user.id, email: user.email });
}));

authRouter.post("/logout", (req, res, next) => {
  req.session.destroy((err) => {
    if (err) {
      next(err);
      return;
    }
    res.clearCookie("dash.sid");
    res.sendStatus(204);
  });
});

// The read-only demo needs no password; server time in the demo's own timezone decides staleness.
authRouter.post("/demo", route(async (req, res) => {
  const user = await findOrCreateDemoUser();
  await refreshDemoIfStale(user.id, todayISO(DEMO_TIMEZONE));
  await regenerate(req);
  req.session.userId = user.id;
  req.session.demo = true;
  req.session.cookie.maxAge = DEMO_SESSION_MS;
  res.json({ id: user.id, email: user.email, demo: true });
}));

authRouter.get("/me", requireAuth, route(async (req, res) => {
  const user = await findUserById(req.userId);
  if (!user) {
    // The session outlived its user row: clear it rather than 500 on every later request.
    req.session.destroy(() => {});
    throw new Unauthorized();
  }
  res.json({ id: user.id, email: user.email, demo: req.session.demo === true });
}));

// Password change and reset

const changeBody = z.object({
  currentPassword: z
    .string()
    .min(1, "Enter your current password")
    .max(PASSWORD_MAX_LENGTH, `Password must be ${PASSWORD_MAX_LENGTH} characters or fewer`),
  newPassword: passwordField,
});

authRouter.post(
  "/change-password",
  requireAuth,
  validate({ body: changeBody }),
  route(async (req, res) => {
    const { currentPassword, newPassword } = req.body as z.infer<typeof changeBody>;

    // The one caller that needs the hash; everything else uses findUserById.
    const user = await findUserByIdWithPassword(req.userId);
    if (!user || !(await verifyPassword(user.password_hash, currentPassword))) throw new Unauthorized("Current password is incorrect");

    // updatePasswordHash deletes every session including this one, so regenerate afterwards, not before.
    await updatePasswordHash(user.id, await hashPassword(newPassword));
    await regenerate(req);
    req.session.userId = user.id;

    res.sendStatus(204);
  }),
);

/** Every answer waits this long, so sending an email can't time-reveal that an account exists. */
export const FORGOT_FLOOR_MS = 1000;

const emailBody = z.object({ email: emailField });

authRouter.post(
  "/forgot-password",
  validate({ body: emailBody }),
  route(async (req, res) => {
    const { email } = req.body as z.infer<typeof emailBody>;
    const floor = new Promise((resolve) => setTimeout(resolve, FORGOT_FLOOR_MS));
    // No reset for the demo: it would hand it a usable password.
    const user = isDemoEmail(email) ? null : await findUserByEmail(email);

    if (user) {
      const raw = await createResetToken(user.id);
      await sendPasswordResetEmail(
        user.email,
        `${config.APP_ORIGIN}/reset-password?token=${raw}`,
      );
    }
    await floor;

    // Always 204, whether or not the account exists, or this is an account-enumeration oracle.
    res.sendStatus(204);
  }),
);

const resetBody = z.object({
  // Comes from the emailed link, so a length failure means a mangled URL, not something the user can edit.
  token: z.string().length(64, "That reset link is not valid"),
  newPassword: passwordField,
});

authRouter.post("/reset-password", validate({ body: resetBody }), route(async (req, res) => {
  const { token, newPassword } = req.body as z.infer<typeof resetBody>;

  const userId = await consumeResetToken(token);
  if (!userId) throw new BadRequest("That reset link is invalid or has expired");

  // Signs out every device: a reset is usually a response to compromise.
  await updatePasswordHash(userId, await hashPassword(newPassword));
  res.sendStatus(204);
}));
