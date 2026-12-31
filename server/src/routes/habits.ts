import { Router } from "express";
import { z } from "zod";
import { HABIT_EMOJI_MAX, HABIT_NAME_MAX, MAX_HABITS, MAX_PER_WEEK, isRealDate } from "@dashboard/shared";
import { requireAuth } from "../middleware/requireAuth";
import { validate } from "../middleware/validate";
import { idParams, isoDate, todayQuery, uuid } from "../validation";
import { BadRequest, Conflict, NotFound } from "../errors";
import { addHabit, deleteHabit, habitMonth, listHabits, reorderHabits, setDone, updateHabit } from "../repositories/habits";
import { route } from "./route";

export const habitsRouter = Router();
// Router level, so a route added to this file is protected by default.
habitsRouter.use(requireAuth);

const dayParams = z.object({ id: uuid, date: isoDate });
const name = z.string().trim().min(1, "Give the habit a name").max(HABIT_NAME_MAX, `Keep the name to ${HABIT_NAME_MAX} characters`);
// Blank becomes null, so an emptied field clears the emoji.
const emoji = z.string().trim().max(HABIT_EMOJI_MAX, `Keep the emoji to ${HABIT_EMOJI_MAX} characters`).transform((s) => s || null);
// Nullable as well as optional: the app sends `emoji: null` for "no emoji".
// Null is every day.
const perWeek = z.number().int().min(1).max(MAX_PER_WEEK).nullable();
const addBody = z.object({ id: uuid.optional(), name, emoji: emoji.nullable().optional(), per_week: perWeek.optional() });
const patchBody = z
  .object({ name: name.optional(), emoji: emoji.nullable().optional(), per_week: perWeek.optional() })
  .refine((b) => b.name !== undefined || b.emoji !== undefined || b.per_week !== undefined, "Nothing to change");
const notFound = () => new NotFound("Habit not found");

// Reads only (CLAUDE.md: no GET writes). `today` is the caller's own date.
habitsRouter.get("/", validate({ query: todayQuery }), route(async (req, res) => {
  res.json(await listHabits(req.userId, (req.query as z.infer<typeof todayQuery>).today));
}));

const monthQuery = z.object({
  month: z.string().refine((m) => isRealDate(`${m}-01`), "Expected a month as YYYY-MM"),
  today: isoDate,
});

// One habit's month, for its sheet. Reads only, like the list.
habitsRouter.get("/:id/days", validate({ params: idParams, query: monthQuery }), route(async (req, res) => {
  const { month, today } = req.query as z.infer<typeof monthQuery>;
  const found = await habitMonth(req.userId, req.params.id!, month, today);
  if (!found) throw notFound();
  res.json(found);
}));

habitsRouter.post("/", validate({ body: addBody }), route(async (req, res) => {
  const b = req.body as z.infer<typeof addBody>;
  const habit = await addHabit(req.userId, b.name, b.emoji ?? null, b.per_week ?? null, b.id);
  if (habit === "full") throw new Conflict(`You can have up to ${MAX_HABITS} habits`);
  res.status(201).json(habit);
}));

// No MAX_HABITS cap (a restore can leave more); bounded far above any real list.
const reorderBody = z.object({ ids: z.array(uuid).max(500) });

habitsRouter.post(
  "/reorder",
  validate({ body: reorderBody }),
  route(async (req, res) => {
    // 400 without saying which id was wrong: a foreign id isn't confirmed to exist.
    if (!(await reorderHabits(req.userId, (req.body as z.infer<typeof reorderBody>).ids))) {
      throw new BadRequest("That isn't your full list of habits");
    }
    res.sendStatus(204);
  }),
);

habitsRouter.patch("/:id", validate({ params: idParams, body: patchBody }), route(async (req, res) => {
  const habit = await updateHabit(req.userId, req.params.id!, req.body as z.infer<typeof patchBody>);
  if (!habit) throw notFound();
  res.json(habit);
}));

habitsRouter.delete("/:id", validate({ params: idParams }), route(async (req, res) => {
  // 404, not 403, for another user's id: a foreign id is not confirmed to exist.
  if (!(await deleteHabit(req.userId, req.params.id!))) throw notFound();
  res.sendStatus(204);
}));

// PUT and DELETE rather than a toggle: repeating either is harmless.
for (const [method, done] of [["put", true], ["delete", false]] as const) {
  habitsRouter[method]("/:id/days/:date", validate({ params: dayParams }), route(async (req, res) => {
    if (!(await setDone(req.userId, req.params.id!, req.params.date!, done))) throw notFound();
    res.sendStatus(204);
  }));
}
