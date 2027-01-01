import express, { Router, type ErrorRequestHandler } from "express";
import { z } from "zod";
import { RESTORE_MAX_BYTES } from "@dashboard/shared";
import { requireAuth } from "../middleware/requireAuth";
import { restoreUserData } from "../repositories/restore";
import { findUserById } from "../repositories/users";
import { AppError, BadRequest } from "../errors";
import { bodyDetails, splitConfig } from "../validation";
import { route } from "./route";

const COULDNT = "This file couldn't be restored. Nothing was changed.";

// Held to their routes' own rules, since the database checks less. Exercises, like sets, are held only to
// what the database checks, so an account's own download always goes back in.
const held = z.object({
  profiles: z.array(bodyDetails).optional(),
  workout_split: z.array(z.object({ config: splitConfig })).optional(),
});

const envelope = z.object({
  format: z.literal("dashboard-export"),
  version: z.literal(1),
  account: z.object({ email: z.string() }),
  tables: z.record(z.string(), z.array(z.record(z.string(), z.unknown()))),
});

export const restoreRouter = Router();
// Router level, and before the parser, so nobody signed out gets a 50 MB body read.
restoreRouter.use(requireAuth);
// Its own parser: the global one stops at 1 MB; the limit applies to the unpacked size of the gzipped file.
restoreRouter.use(express.json({ limit: RESTORE_MAX_BYTES }));

/** A pg error from a value, a constraint or a limit (54: nested too deep for it), rather than from the connection. */
const isDataError = (err: unknown) =>
  typeof err === "object" && err !== null && /^(2[23]|54)/.test(String((err as { code?: unknown }).code));

function restoreRoute(dryRun: boolean) {
  return route(async (req, res) => {
    try {
      // Only a download of another version is told so; anything else, even non-JSON, can't be restored.
      const body = req.body as Record<string, unknown>;
      if (body?.format !== "dashboard-export") throw new BadRequest(COULDNT);
      if (body.version !== 1) throw new BadRequest("This download is from a different version of the app.");
      const parsed = envelope.safeParse(body);
      if (!parsed.success || !held.safeParse(parsed.data.tables).success) throw new BadRequest(COULDNT);
      const user = await findUserById(req.userId);
      if (!user || user.email.toLowerCase() !== parsed.data.account.email.toLowerCase()) {
        throw new BadRequest("This download belongs to another account.");
      }
      const result = await restoreUserData(req.userId, parsed.data.tables, { dryRun });
      res.json(result);
    } catch (err) {
      // A RangeError is a file nested so deep that writing it out again runs out of stack. Newer Nodes manage it, and pg refuses it.
      throw isDataError(err) || err instanceof RangeError ? new BadRequest(COULDNT) : err;
    }
  });
}

// Preview runs the identical restore and rolls back, so its numbers are what the restore will do.
restoreRouter.post("/preview", restoreRoute(true));
restoreRouter.post("/", restoreRoute(false));

/** body-parser's failures (bad JSON, too large, broken gzip) are the file's fault, not a 500. */
const parserErrors: ErrorRequestHandler = (err, _req, _res, next) => {
  const status = (err as { status?: unknown })?.status;
  const fromParser = !(err instanceof AppError) && typeof status === "number" && status >= 400 && status < 500;
  next(fromParser ? new BadRequest(COULDNT) : err);
};
restoreRouter.use(parserErrors);
