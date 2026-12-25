import { Router } from "express";
import { z } from "zod";
import { LIMITS, MAX_LIFT_GOALS } from "@dashboard/shared";
import { requireAuth } from "../middleware/requireAuth";
import { validate } from "../middleware/validate";
import { exerciseName, within } from "../validation";
import { addLiftGoal, deleteGoal, listGoals, setWeightGoal } from "../repositories/goals";
import { Conflict, NotFound } from "../errors";
import { route } from "./route";

export const goalsRouter = Router();
// Router level, so a route added to this file is protected by default.
goalsRouter.use(requireAuth);

const targetKg = within(LIMITS.goalKg);
const weightBody = z.object({ target_kg: targetKg });

goalsRouter.get("/", route(async (req, res) => {
  res.json(await listGoals(req.userId));
}));

goalsRouter.put("/weight", validate({ body: weightBody }), route(async (req, res) => {
  res.json(await setWeightGoal(req.userId, (req.body as z.infer<typeof weightBody>).target_kg));
}));

const liftBody = z.object({ exercise_name: exerciseName, target_kg: targetKg });

goalsRouter.post("/lifts", validate({ body: liftBody }), route(async (req, res) => {
  const b = req.body as z.infer<typeof liftBody>;
  const goal = await addLiftGoal(req.userId, b.exercise_name, b.target_kg);
  if (goal === "full") throw new Conflict(`You can have up to ${MAX_LIFT_GOALS} lift goals`);
  if (goal === "duplicate") throw new Conflict("That lift already has a goal");
  res.status(201).json(goal);
}));

goalsRouter.delete("/:id", validate({ params: z.object({ id: z.string().uuid() }) }), route(async (req, res) => {
  // 404, not 403, for another user's id: a foreign id is not confirmed to exist.
  if (!(await deleteGoal(req.userId, req.params.id!))) throw new NotFound("Goal not found");
  res.sendStatus(204);
}));
