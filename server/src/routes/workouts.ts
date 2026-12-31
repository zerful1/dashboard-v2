import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/requireAuth";
import { validate } from "../middleware/validate";
import { isoDate, sessionSnapshot } from "../validation";
import {
  findSession,
  listSessions,
  listHistoryDayNames,
  getOrCreateSession,
} from "../repositories/sessions";
import { getSplit } from "../repositories/split";
import { listSets, upsertSet, deleteSet, lastTimes, putBackSet } from "../repositories/sets";
import { computeRecommendation, liftProgress } from "@dashboard/shared";
import { recentSessionGroups } from "../repositories/coaching";
import { liftRows, sessionDetail, historyExerciseNames, setCounts } from "../repositories/stats";
import { Conflict, NotFound } from "../errors";

export const workoutsRouter = Router();
workoutsRouter.use(requireAuth);

workoutsRouter.get(
  "/session",
  validate({ query: z.object({ date: isoDate, day_type: z.coerce.number().int().positive() }) }),
  async (req, res, next) => {
    try {
      const { date, day_type } = req.query as unknown as { date: string; day_type: number };
      // Deliberately does NOT create: browsing a day you skip must leave no phantom session in history.
      res.json(await findSession(req.userId, date, day_type));
    } catch (err) {
      next(err);
    }
  },
);

workoutsRouter.get(
  "/sessions",
  validate({
    query: z.object({
      limit: z.coerce.number().int().min(1).max(100).default(20),
      offset: z.coerce.number().int().min(0).default(0),
      day_name: z.string().max(60).optional(),
      since: isoDate.optional(),
    }),
  }),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as { limit: number; offset: number; day_name?: string; since?: string };
      res.json(
        await listSessions(req.userId, {
          limit: q.limit,
          offset: q.offset,
          dayName: q.day_name,
          since: q.since,
        }),
      );
    } catch (err) {
      next(err);
    }
  },
);

workoutsRouter.get("/day-names", async (req, res, next) => {
  try {
    res.json(await listHistoryDayNames(req.userId));
  } catch (err) {
    next(err);
  }
});

const repsCount = z.number().int().min(1).max(200);

const setBody = z
  .object({
    date: isoDate,
    day_type: z.number().int().positive(),
    exercise_name: z.string().trim().min(1).max(80),
    set_number: z.number().int().min(1).max(20),
    weight_kg: z.number().min(0).max(500),
    reps: repsCount.optional(),
    // A single-sided set sends both sides and no `reps`; the count is derived below as the lower side.
    reps_left: repsCount.optional(),
    reps_right: repsCount.optional(),
    is_bodyweight: z.boolean().default(false),
  })
  .superRefine((b, ctx) => {
    const sides = [b.reps_left, b.reps_right].filter((v) => v !== undefined).length;
    if (sides === 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [b.reps_left === undefined ? "reps_left" : "reps_right"],
        message: "Send both sides or neither",
      });
    } else if (sides === 2 && b.reps !== undefined) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["reps"], message: "Send reps or both sides, not both" });
    } else if (sides === 0 && b.reps === undefined) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["reps"], message: "Required" });
    }
  });

workoutsRouter.post("/sets", validate({ body: setBody }), async (req, res, next) => {
  try {
    const b = req.body as z.infer<typeof setBody>;
    // Logging a set creates the session; a viewed-but-unused day leaves nothing behind.
    const split = await getSplit(req.userId);
    const session = await getOrCreateSession(req.userId, b.date, b.day_type, split);

    const sides =
      b.reps_left !== undefined && b.reps_right !== undefined ? { left: b.reps_left, right: b.reps_right } : null;
    res.status(201).json(
      await upsertSet(req.userId, {
        sessionId: session.id,
        exerciseName: b.exercise_name,
        setNumber: b.set_number,
        weightKg: b.weight_kg,
        // Validated above: `reps` is present exactly when the sides are not.
        reps: sides ? Math.min(sides.left, sides.right) : b.reps!,
        repsLeft: sides?.left ?? null,
        repsRight: sides?.right ?? null,
        isBodyweight: b.is_bodyweight,
      }),
    );
  } catch (err) {
    next(err);
  }
});

const undoSetBody = z
  .object({
    session: sessionSnapshot,
    exercise_name: z.string().min(1).max(80),
    set_number: z.number().int().min(1).max(30000),
    weight_kg: z.number().min(0),
    reps: z.number().int().min(1).max(30000),
    reps_left: repsCount.nullable(),
    reps_right: repsCount.nullable(),
    is_bodyweight: z.boolean(),
  })
  // The table's own rule (005), so a bad body is a 400 and not a 500.
  .refine(
    (b) =>
      b.reps_left === null || b.reps_right === null
        ? b.reps_left === b.reps_right
        : b.reps === Math.min(b.reps_left, b.reps_right),
    { message: "Send both sides with the lower as reps, or neither", path: ["reps"] },
  );

/** Undo: never replaces a set, and the session goes back under its own name, not one from today's split. */
workoutsRouter.post("/sets/undo-delete", validate({ body: undoSetBody }), async (req, res, next) => {
  try {
    const b = req.body as z.infer<typeof undoSetBody>;
    const set = await putBackSet(req.userId, b.session, {
      exerciseName: b.exercise_name,
      setNumber: b.set_number,
      weightKg: b.weight_kg,
      reps: b.reps,
      repsLeft: b.reps_left,
      repsRight: b.reps_right,
      isBodyweight: b.is_bodyweight,
    });
    if (!set) {
      next(new Conflict(`Set ${b.set_number} has been logged again, so the old one stays deleted`));
      return;
    }
    res.status(201).json(set);
  } catch (err) {
    next(err);
  }
});

workoutsRouter.get(
  "/sets",
  validate({ query: z.object({ session_id: z.string().uuid() }) }),
  async (req, res, next) => {
    try {
      const { session_id } = req.query as unknown as { session_id: string };
      res.json(await listSets(req.userId, session_id));
    } catch (err) {
      next(err);
    }
  },
);

workoutsRouter.delete(
  "/sets/:id",
  validate({ params: z.object({ id: z.string().uuid() }) }),
  async (req, res, next) => {
    try {
      const ok = await deleteSet(req.userId, req.params.id!);
      if (!ok) {
        next(new NotFound("Set not found"));
        return;
      }
      res.sendStatus(204);
    } catch (err) {
      next(err);
    }
  },
);

/** One name or many: `?name=A` arrives as a string, `?name=A&name=B` as an array. */
const exerciseNames = z.preprocess(
  (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]),
  z.array(z.string().trim().min(1).max(80)).min(1).max(50),
);

workoutsRouter.get(
  "/last-times",
  validate({ query: z.object({ before: isoDate, name: exerciseNames }) }),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as { before: string; name: string[] };
      res.json(await lastTimes(req.userId, q.name, q.before));
    } catch (err) {
      next(err);
    }
  },
);

workoutsRouter.get(
  "/coaching",
  validate({ query: z.object({ exercise_name: z.string().trim().min(1).max(80) }) }),
  async (req, res, next) => {
    try {
      const { exercise_name } = req.query as unknown as { exercise_name: string };
      // 20 sessions: the lift's step is learned from its own jumps (liftStep), which can lie further back.
      const groups = await recentSessionGroups(req.userId, exercise_name, 20);
      // null for an exercise with no history: the client renders nothing rather than inventing encouragement.
      res.json(computeRecommendation(groups));
    } catch (err) {
      next(err);
    }
  },
);

workoutsRouter.get(
  "/stats",
  validate({ query: z.object({ exercise_name: z.string().trim().min(1).max(80) }) }),
  async (req, res, next) => {
    try {
      const { exercise_name } = req.query as unknown as { exercise_name: string };
      res.json(await liftRows(req.userId, exercise_name));
    } catch (err) {
      next(err);
    }
  },
);

/** The Stats overview: every lift's status as of the client's today. The server is UTC. */
workoutsRouter.get(
  "/progress",
  validate({ query: z.object({ today: isoDate }) }),
  async (req, res, next) => {
    try {
      const { today } = req.query as unknown as { today: string };
      res.json(liftProgress(await liftRows(req.userId), today));
    } catch (err) {
      next(err);
    }
  },
);

/** The muscle map's figures; what each exercise works is added up in shared. */
workoutsRouter.get("/set-counts", validate({ query: z.object({ since: isoDate }) }), async (req, res, next) => {
  try {
    const { since } = req.query as unknown as { since: string };
    res.json(await setCounts(req.userId, since));
  } catch (err) {
    next(err);
  }
});

workoutsRouter.get(
  "/session-detail",
  validate({ query: z.object({ session_id: z.string().uuid() }) }),
  async (req, res, next) => {
    try {
      const { session_id } = req.query as unknown as { session_id: string };
      // Scoped by user, so an unknown or foreign id yields empty rather than another account's session.
      res.json(await sessionDetail(req.userId, session_id));
    } catch (err) {
      next(err);
    }
  },
);

workoutsRouter.get("/exercise-names", async (req, res, next) => {
  try {
    res.json(await historyExerciseNames(req.userId));
  } catch (err) {
    next(err);
  }
});
