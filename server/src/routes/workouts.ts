import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/requireAuth";
import { validate } from "../middleware/validate";
import { exerciseName, idParams, isoDate, sessionIdQuery, sessionSnapshot, todayQuery, within } from "../validation";
import {
  findSession,
  listSessions,
  listHistoryDayNames,
  getOrCreateSession,
} from "../repositories/sessions";
import { getSplit } from "../repositories/split";
import { listSets, upsertSet, deleteSet, lastTimes, putBackSet } from "../repositories/sets";
import { listCardio } from "../repositories/cardio";
import { computeRecommendation, liftProgress, EXERCISE_NAME_MAX, LIMITS, MAX_DAY_EXERCISES, MAX_SETS, type LoggedSession, type SessionContents } from "@dashboard/shared";
import { recentSessionGroups } from "../repositories/coaching";
import { liftRows, historyExerciseNames, setCounts } from "../repositories/stats";
import { Conflict, NotFound } from "../errors";
import { route } from "./route";

export const workoutsRouter = Router();
workoutsRouter.use(requireAuth);

const sessionQuery = z.object({ date: isoDate, day_type: z.coerce.number().int().positive() });
const sessionsQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
  day_name: z.string().max(60).optional(),
  since: isoDate.optional(),
});
const exerciseQuery = z.object({ exercise_name: exerciseName });

/** All that is in a session. Both lists are scoped by user, so someone else's session is an empty one. */
async function contentsOf(userId: string, sessionId: string): Promise<SessionContents> {
  const [sets, cardio] = await Promise.all([listSets(userId, sessionId), listCardio(userId, sessionId)]);
  return { sets, cardio };
}

workoutsRouter.get(
  "/session",
  validate({ query: sessionQuery }),
  route(async (req, res) => {
    const { date, day_type } = req.query as unknown as z.infer<typeof sessionQuery>;
    // Deliberately does NOT create: browsing a day you skip must leave no phantom session in history.
    const session = await findSession(req.userId, date, day_type);
    if (!session) {
      res.json(null);
      return;
    }
    res.json({ ...session, ...(await contentsOf(req.userId, session.id)) } satisfies LoggedSession);
  }),
);

workoutsRouter.get(
  "/sessions",
  validate({ query: sessionsQuery }),
  route(async (req, res) => {
    const q = req.query as unknown as z.infer<typeof sessionsQuery>;
    res.json(
      await listSessions(req.userId, {
        limit: q.limit,
        offset: q.offset,
        dayName: q.day_name,
        since: q.since,
      }),
    );
  }),
);

workoutsRouter.get("/day-names", route(async (req, res) => {
  res.json(await listHistoryDayNames(req.userId));
}));

const repsCount = within(LIMITS.reps);

const setBody = z
  .object({
    date: isoDate,
    day_type: z.number().int().positive(),
    exercise_name: exerciseName,
    set_number: z.number().int().min(1).max(MAX_SETS),
    weight_kg: within(LIMITS.setKg),
    reps: repsCount.optional(),
    // A single-sided set sends both sides and no `reps`; the count is derived below as the lower side.
    reps_left: repsCount.optional(),
    reps_right: repsCount.optional(),
    is_bodyweight: z.boolean().default(false),
    // The app says so of every set. Without it, as an older copy of the app sends, a set replaces the one with its number.
    is_new: z.boolean().default(false),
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

workoutsRouter.post("/sets", validate({ body: setBody }), route(async (req, res) => {
  const b = req.body as z.infer<typeof setBody>;
  // Logging a set creates the session; a viewed-but-unused day leaves nothing behind.
  const split = await getSplit(req.userId);
  const session = await getOrCreateSession(req.userId, b.date, b.day_type, split);

  const sides =
    b.reps_left !== undefined && b.reps_right !== undefined ? { left: b.reps_left, right: b.reps_right } : null;
  const set = await upsertSet(req.userId, {
    sessionId: session.id,
    exerciseName: b.exercise_name,
    setNumber: b.set_number,
    weightKg: b.weight_kg,
    // Validated above: `reps` is present exactly when the sides are not.
    reps: sides ? Math.min(sides.left, sides.right) : b.reps!,
    repsLeft: sides?.left ?? null,
    repsRight: sides?.right ?? null,
    isBodyweight: b.is_bodyweight,
    isNew: b.is_new,
  });
  if (!set) throw new Conflict(`Set ${b.set_number} was already logged. This one isn't saved.`);
  res.status(201).json(set);
}));

const undoSetBody = z
  .object({
    session: sessionSnapshot,
    exercise_name: z.string().min(1).max(EXERCISE_NAME_MAX),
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
workoutsRouter.post("/sets/undo-delete", validate({ body: undoSetBody }), route(async (req, res) => {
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
  if (!set) throw new Conflict(`Set ${b.set_number} has been logged again, so the old one stays deleted`);
  res.status(201).json(set);
}));

// This and GET /cardio are for an app left open since before /session held both.
workoutsRouter.get(
  "/sets",
  validate({ query: sessionIdQuery }),
  route(async (req, res) => {
    const { session_id } = req.query as z.infer<typeof sessionIdQuery>;
    res.json(await listSets(req.userId, session_id));
  }),
);

workoutsRouter.delete(
  "/sets/:id",
  validate({ params: idParams }),
  route(async (req, res) => {
    const ok = await deleteSet(req.userId, req.params.id!);
    if (!ok) throw new NotFound("Set not found");
    res.sendStatus(204);
  }),
);

/** One name or many: `?name=A` arrives as a string, `?name=A&name=B` as an array. */
const exerciseNames = z.preprocess(
  (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]),
  z.array(exerciseName).min(1).max(MAX_DAY_EXERCISES),
);

const lastTimesQuery = z.object({ before: isoDate, name: exerciseNames });

workoutsRouter.get(
  "/last-times",
  validate({ query: lastTimesQuery }),
  route(async (req, res) => {
    const q = req.query as z.infer<typeof lastTimesQuery>;
    res.json(await lastTimes(req.userId, q.name, q.before));
  }),
);

// Optional: an app from before it was added asks without.
const coachingQuery = exerciseQuery.extend({ before: isoDate.optional() });

workoutsRouter.get(
  "/coaching",
  validate({ query: coachingQuery }),
  route(async (req, res) => {
    const { exercise_name, before } = req.query as z.infer<typeof coachingQuery>;
    // 20 sessions: the lift's step is learned from its own jumps (liftStep), which can lie further back.
    const groups = await recentSessionGroups(req.userId, exercise_name, 20, before);
    // null for an exercise with no history: the client renders nothing rather than inventing encouragement.
    res.json(computeRecommendation(groups));
  }),
);

workoutsRouter.get(
  "/stats",
  validate({ query: exerciseQuery }),
  route(async (req, res) => {
    const { exercise_name } = req.query as z.infer<typeof exerciseQuery>;
    res.json(await liftRows(req.userId, exercise_name));
  }),
);

/** The Stats overview: every lift's status as of the client's today. The server is UTC. */
workoutsRouter.get(
  "/progress",
  validate({ query: todayQuery }),
  route(async (req, res) => {
    const { today } = req.query as z.infer<typeof todayQuery>;
    res.json(liftProgress(await liftRows(req.userId), today));
  }),
);

const sinceQuery = z.object({ since: isoDate });

/** The muscle map's figures; what each exercise works is added up in shared. */
workoutsRouter.get("/set-counts", validate({ query: sinceQuery }), route(async (req, res) => {
  const { since } = req.query as z.infer<typeof sinceQuery>;
  res.json(await setCounts(req.userId, since));
}));

workoutsRouter.get(
  "/session-detail",
  validate({ query: sessionIdQuery }),
  route(async (req, res) => {
    const { session_id } = req.query as z.infer<typeof sessionIdQuery>;
    res.json(await contentsOf(req.userId, session_id));
  }),
);

workoutsRouter.get("/exercise-names", route(async (req, res) => {
  res.json(await historyExerciseNames(req.userId));
}));
