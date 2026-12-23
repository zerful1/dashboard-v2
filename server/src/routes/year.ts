import { Router } from "express";
import { z } from "zod";
import { daysBetweenISO, type YearDays } from "@dashboard/shared";
import { requireAuth } from "../middleware/requireAuth";
import { validate } from "../middleware/validate";
import { isoDate } from "../validation";
import { dayTotals } from "../repositories/foodLog";
import { habitCounts } from "../repositories/habits";
import { listSessions } from "../repositories/sessions";

export const yearRouter = Router();
yearRouter.use(requireAuth);

/** The map's 53 weeks, and back to the January before them. */
const MOST_DAYS = 2 * 366 + 7;
const query = z
  .object({ from: isoDate, to: isoDate })
  .refine((q) => q.from <= q.to && daysBetweenISO(q.from, q.to) <= MOST_DAYS, "At most two years");

yearRouter.get("/", validate({ query }), async (req, res, next) => {
  try {
    const { from, to } = req.query as { from: string; to: string };
    const [sessions, food, habits] = await Promise.all([
      // Far above two sessions a day; the list is newest first, so a cut would only lose the oldest.
      listSessions(req.userId, { since: from, limit: 2 * MOST_DAYS, offset: 0 }),
      dayTotals(req.userId, from, to),
      habitCounts(req.userId, from, to),
    ]);
    const body: YearDays = { sessions, food: food.map(({ date, calories }) => ({ date, calories })), habits };
    res.json(body);
  } catch (err) {
    next(err);
  }
});
