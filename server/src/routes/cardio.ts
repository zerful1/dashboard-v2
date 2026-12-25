import { Router } from "express";
import { z } from "zod";
import { CARDIO_NAME_MAX, LIMITS } from "@dashboard/shared";
import { requireAuth } from "../middleware/requireAuth";
import { validate } from "../middleware/validate";
import { isoDate, isoInstant, sessionSnapshot, within } from "../validation";
import { getSplit } from "../repositories/split";
import { getOrCreateSession } from "../repositories/sessions";
import { listCardio, addCardio, updateCardio, deleteCardio, putBackCardio } from "../repositories/cardio";
import { NotFound } from "../errors";
import { route } from "./route";

export const cardioRouter = Router();
cardioRouter.use(requireAuth);

const measure = within(LIMITS.cardioOther).nullable().default(null);

const fields = z.object({
  exercise: z.string().trim().min(1).max(CARDIO_NAME_MAX),
  distance_miles: measure,
  duration_minutes: within(LIMITS.cardioMinutes).int().nullable().default(null),
  speed: measure,
  incline: measure,
  calories_burned: within(LIMITS.cardioKcal).int().nullable().default(null),
});

const sessionIdQuery = z.object({ session_id: z.string().uuid() });

const createBody = fields.extend({
  date: isoDate,
  day_type: z.number().int().positive(),
});

cardioRouter.get(
  "/",
  validate({ query: sessionIdQuery }),
  route(async (req, res) => {
    const { session_id } = req.query as z.infer<typeof sessionIdQuery>;
    res.json(await listCardio(req.userId, session_id));
  }),
);

cardioRouter.post("/", validate({ body: createBody }), route(async (req, res) => {
  const b = req.body as z.infer<typeof createBody>;
  // Same rule as sets: logging creates the session.
  const split = await getSplit(req.userId);
  const session = await getOrCreateSession(req.userId, b.date, b.day_type, split);
  res.status(201).json(await addCardio(req.userId, session.id, b));
}));

/** Distance, speed and incline had no ceiling once, and what is deleted has to go back. */
const anyMeasure = z.number().min(0).nullable().default(null);

const undoBody = fields.extend({
  session: sessionSnapshot,
  id: z.string().uuid(),
  created_at: isoInstant.nullable(),
  distance_miles: anyMeasure,
  speed: anyMeasure,
  incline: anyMeasure,
});

/** Undo: the session goes back under its own name, where POST / would name it from today's split. */
cardioRouter.post("/undo-delete", validate({ body: undoBody }), route(async (req, res) => {
  const { session, ...entry } = req.body as z.infer<typeof undoBody>;
  res.status(201).json(await putBackCardio(req.userId, session, entry));
}));

cardioRouter.patch(
  "/:id",
  validate({ params: z.object({ id: z.string().uuid() }), body: fields }),
  route(async (req, res) => {
    const updated = await updateCardio(
      req.userId,
      req.params.id!,
      req.body as z.infer<typeof fields>,
    );
    if (!updated) throw new NotFound("Cardio entry not found");
    res.json(updated);
  }),
);

cardioRouter.delete(
  "/:id",
  validate({ params: z.object({ id: z.string().uuid() }) }),
  route(async (req, res) => {
    const ok = await deleteCardio(req.userId, req.params.id!);
    if (!ok) throw new NotFound("Cardio entry not found");
    res.sendStatus(204);
  }),
);
