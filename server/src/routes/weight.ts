import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/requireAuth";
import { validate } from "../middleware/validate";
import { LIMITS, WEIGH_IN_NOTE_MAX } from "@dashboard/shared";
import { idParams, isoDate, isoInstant, within } from "../validation";
import { listWeights, upsertWeight, deleteWeight, putBackWeight } from "../repositories/bodyWeight";
import { Conflict, NotFound } from "../errors";
import { fillWeightGoalStart } from "../repositories/goals";
import { route } from "./route";

export const weightRouter = Router();

// Router level, so a route added to this file is protected by default.
weightRouter.use(requireAuth);

const entryBody = z.object({
  // The client sends its own calendar day: a server-side today is wrong outside the deployment's timezone.
  date: isoDate,
  weight_kg: within(LIMITS.bodyKg),
  notes: z.string().max(WEIGH_IN_NOTE_MAX).nullish(),
});

weightRouter.get("/", route(async (req, res) => {
  res.json(await listWeights(req.userId));
}));

// POST upserts, so there is deliberately no PATCH: one weigh-in per day.
weightRouter.post("/", validate({ body: entryBody }), route(async (req, res) => {
  const entry = await upsertWeight(req.userId, req.body as z.infer<typeof entryBody>);
  // A weight goal set before any weigh-in takes this one as its start.
  await fillWeightGoalStart(req.userId, entry.weight_kg);
  res.status(201).json(entry);
}));

const undoBody = entryBody.extend({ created_at: isoInstant });

/** Undo: unlike POST /, never replaces a weigh-in logged for that day since. */
weightRouter.post("/undo-delete", validate({ body: undoBody }), route(async (req, res) => {
  const entry = await putBackWeight(req.userId, req.body as z.infer<typeof undoBody>);
  if (!entry) throw new Conflict("That day has a new weigh-in, so the old one stays deleted");
  await fillWeightGoalStart(req.userId, entry.weight_kg);
  res.status(201).json(entry);
}));

weightRouter.delete(
  "/:id",
  validate({ params: idParams }),
  route(async (req, res) => {
    const ok = await deleteWeight(req.userId, req.params.id!);
    // 404 not 403: a foreign id is not confirmed to exist, and the repository can't tell the cases apart.
    if (!ok) throw new NotFound("Entry not found");
    res.sendStatus(204);
  }),
);
