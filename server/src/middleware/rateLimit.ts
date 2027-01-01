import type { Request, RequestHandler } from "express";
import { TooManyRequests } from "../errors";

export interface RateLimitOptions {
  /** How many requests one key may make in a window. */
  max: number;
  windowMs: number;
  /** What is counted. The caller's address unless told otherwise; null skips the request. */
  key?: (req: Request) => string | null;
  /** Injected by tests, so a window can end without waiting for it. */
  now?: () => number;
}

/** Past this many live keys, a request sweeps the expired ones before counting. */
const SWEEP_AT = 5000;

/** A fixed-window limiter in memory: a Postgres counter would be a write on a GET, so it is approximate. */
export function rateLimit({ max, windowMs, key = (req) => req.ip ?? null, now = Date.now }: RateLimitOptions): RequestHandler {
  const hits = new Map<string, { count: number; resetAt: number }>();

  return (req, res, next) => {
    const k = key(req);
    if (k === null) {
      next();
      return;
    }
    const t = now();
    if (hits.size >= SWEEP_AT) {
      for (const [id, hit] of hits) if (hit.resetAt <= t) hits.delete(id);
      // Still full of live keys: forget them rather than grow without bound.
      if (hits.size >= SWEEP_AT) hits.clear();
    }
    let hit = hits.get(k);
    if (!hit || hit.resetAt <= t) {
      hit = { count: 0, resetAt: t + windowMs };
      hits.set(k, hit);
    }
    hit.count++;
    if (hit.count > max) {
      res.set("Retry-After", String(Math.ceil((hit.resetAt - t) / 1000)));
      next(new TooManyRequests());
      return;
    }
    next();
  };
}

const MINUTE = 60 * 1000;

/** Only POSTs count, and never sign-out: leaving must always work. */
const authPost = (req: Request) => (req.method === "POST" && req.path !== "/logout" ? (req.ip ?? null) : null);

/** Per account asked about, there or not, so a 429 reveals nothing. */
const askedEmail = (req: Request) => {
  const email = (req.body as { email?: unknown } | undefined)?.email;
  return req.method === "POST" && typeof email === "string" ? email.trim().toLowerCase().slice(0, 254) : null;
};

/** Deleting the account checks a password: an argon2 hash per guess, like a login. */
const accountDelete = (req: Request) => (req.method === "DELETE" && req.path === "/" ? (req.ip ?? null) : null);

/** The app's limits, built once per instance. */
export function buildRateLimits(): {
  auth: RequestHandler;
  login: RequestHandler;
  forgotPassword: RequestHandler;
  food: RequestHandler;
  accountDelete: RequestHandler;
} {
  return {
    auth: rateLimit({ max: 30, windowMs: 15 * MINUTE, key: authPost }),
    // Guesses at one account from many addresses. Someone could use it up to keep the owner from signing in, so
    // it is far more than a person needs, and only a new sign-in waits: a device signed in already stays so.
    login: rateLimit({ max: 50, windowMs: 60 * MINUTE, key: askedEmail }),
    // No inbox gets flooded.
    forgotPassword: rateLimit({ max: 5, windowMs: 60 * MINUTE, key: askedEmail }),
    food: rateLimit({ max: 60, windowMs: MINUTE }),
    accountDelete: rateLimit({ max: 10, windowMs: 15 * MINUTE, key: accountDelete }),
  };
}
