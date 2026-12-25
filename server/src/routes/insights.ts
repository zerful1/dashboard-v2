import { Router } from "express";
import { z } from "zod";
import { isMonday, PROJECTION_RULES, projectGoal, recordEvents, shiftISO, weeklyReview } from "@dashboard/shared";
import { requireAuth } from "../middleware/requireAuth";
import { validate } from "../middleware/validate";
import { isoDate } from "../validation";
import { getSplit } from "../repositories/split";
import { listTargets } from "../repositories/nutritionTargets";
import { recordRows, reviewInputs } from "../repositories/insights";
import { listGoals, liftPoints, weightPoints } from "../repositories/goals";
import { route } from "./route";

export const insightsRouter = Router();
// Router level, so a route added to this file is protected by default.
insightsRouter.use(requireAuth);

// The client names the week by its Monday; the server never works out a "today".
const weekQuery = z.object({ week: z.string().refine(isMonday, "Expected a Monday as YYYY-MM-DD") });

insightsRouter.get("/review", validate({ query: weekQuery }), route(async (req, res) => {
  const { week } = req.query as z.infer<typeof weekQuery>;
  // One read spanning the week before and this one.
  const [inputs, split, targets] = await Promise.all([
    reviewInputs(req.userId, shiftISO(week, -7), shiftISO(week, 6)),
    getSplit(req.userId),
    listTargets(req.userId),
  ]);
  res.json(weeklyReview(inputs, week, split, targets));
}));

insightsRouter.get("/records", route(async (req, res) => {
  res.json(recordEvents(await recordRows(req.userId)));
}));

const todayQuery = z.object({ today: isoDate });

insightsRouter.get("/projections", validate({ query: todayQuery }), route(async (req, res) => {
  const { today } = req.query as z.infer<typeof todayQuery>;
  const goals = await listGoals(req.userId);
  res.json(
    await Promise.all(
      goals.map(async (goal) => {
        const from = shiftISO(today, -PROJECTION_RULES[goal.kind].windowDays);
        const points =
          goal.kind === "weight"
            ? await weightPoints(req.userId, from, today)
            : await liftPoints(req.userId, goal.exercise_name!, from, today);
        return projectGoal(goal, points, today);
      }),
    ),
  );
}));
