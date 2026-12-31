import { Router } from "express";
import { z } from "zod";
import { LIMITS, MAX_LIFT_GOALS } from "@dashboard/shared";
import { requireAuth } from "../middleware/requireAuth";
import { validate } from "../middleware/validate";
import { exerciseName, idParams, isoDate, isoInstant, within } from "../validation";
import { addLiftGoal, deleteGoal, listGoals, putBackGoal, setWeightGoal } from "../repositories/goals";
import { Conflict, NotFound } from "../errors";
import { route } from "./route";

export const goalsRouter = Router();
// Router level, so a route added to this file is protected by default.
goalsRouter.use(requireAuth);

const targetKg = within(LIMITS.goalKg);
// The user's day, from which the start is counted. Optional: an app from before it was added sends none.
const today = isoDate.optional();
const weightBody = z.object({ target_kg: targetKg, today });

goalsRouter.get("/", route(async (req, res) => {
  res.json(await listGoals(req.userId));
}));

goalsRouter.put("/weight", validate({ body: weightBody }), route(async (req, res) => {
  const b = req.body as z.infer<typeof weightBody>;
  res.json(await setWeightGoal(req.userId, b.target_kg, b.today));
}));

const liftBody = z.object({ exercise_name: exerciseName, target_kg: targetKg, today });

goalsRouter.post("/lifts", validate({ body: liftBody }), route(async (req, res) => {
  const b = req.body as z.infer<typeof liftBody>;
  const goal = await addLiftGoal(req.userId, b.exercise_name, b.target_kg, b.today);
  if (goal === "full") throw new Conflict(`You can have up to ${MAX_LIFT_GOALS} lift goals`);
  if (goal === "duplicate") throw new Conflict("That lift already has a goal");
  res.status(201).json(goal);
}));

// The table itself refuses a lift goal with no lift, and a weight goal with one.
const undoBody = z.object({
  kind: z.enum(["weight", "lift"]),
  exercise_name: exerciseName.nullable(),
  target_kg: targetKg,
  start_kg: z.number().min(0).max(10_000).nullable(),
  created_at: isoInstant,
});

/** Undo: unlike the two above, keeps the start the goal had and never replaces one set since. */
goalsRouter.post("/undo-delete", validate({ body: undoBody }), route(async (req, res) => {
  const goal = await putBackGoal(req.userId, req.body as z.infer<typeof undoBody>);
  if (!goal) throw new Conflict("There's a newer goal in its place, so the old one stays removed");
  res.status(201).json(goal);
}));

goalsRouter.delete("/:id", validate({ params: idParams }), route(async (req, res) => {
  // 404, not 403, for another user's id: a foreign id is not confirmed to exist.
  if (!(await deleteGoal(req.userId, req.params.id!))) throw new NotFound("Goal not found");
  res.sendStatus(204);
}));
