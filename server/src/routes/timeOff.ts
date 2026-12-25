import { Router } from "express";
import { z } from "zod";
import { daysBetweenISO } from "@dashboard/shared";
import { requireAuth } from "../middleware/requireAuth";
import { validate } from "../middleware/validate";
import { isoDate } from "../validation";
import { Conflict, NotFound } from "../errors";
import { addTimeOff, deleteTimeOff, listTimeOff, updateTimeOff } from "../repositories/timeOff";
import { route } from "./route";

export const timeOffRouter = Router();
// Router level, so a route added to this file is protected by default.
timeOffRouter.use(requireAuth);

const idParams = z.object({ id: z.string().uuid() });
const body = z
  .object({
    start_date: isoDate,
    end_date: isoDate,
    // Blank becomes null, so an emptied field clears it.
    reason: z.string().trim().max(24, "Keep the reason to 24 characters").transform((s) => s || null).nullable().default(null),
  })
  .refine((b) => b.end_date >= b.start_date, "The last day is before the first")
  .refine((b) => daysBetweenISO(b.start_date, b.end_date) < 366, "Keep it to a year at most");
const overlap = () => new Conflict("Some of those days are already time off");
const notFound = () => new NotFound("Time off not found");

timeOffRouter.get("/", route(async (req, res) => {
  res.json(await listTimeOff(req.userId));
}));

timeOffRouter.post("/", validate({ body }), route(async (req, res) => {
  const added = await addTimeOff(req.userId, req.body as z.infer<typeof body>);
  if (added === "overlap") throw overlap();
  res.status(201).json(added);
}));

timeOffRouter.put("/:id", validate({ params: idParams, body }), route(async (req, res) => {
  const saved = await updateTimeOff(req.userId, req.params.id!, req.body as z.infer<typeof body>);
  if (saved === "overlap") throw overlap();
  // 404, not 403, for another user's id: a foreign id is not confirmed to exist.
  if (!saved) throw notFound();
  res.json(saved);
}));

timeOffRouter.delete("/:id", validate({ params: idParams }), route(async (req, res) => {
  if (!(await deleteTimeOff(req.userId, req.params.id!))) throw notFound();
  res.sendStatus(204);
}));
