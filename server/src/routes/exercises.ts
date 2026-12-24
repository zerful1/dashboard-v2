import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/requireAuth";
import { validate } from "../middleware/validate";
import { evaluateRename, getDayName, MUSCLES, NOTE_MAX } from "@dashboard/shared";
import {
  listExercises,
  listAllExerciseNames,
  addExercise,
  deleteExercise,
  putBackExercise,
  reorderExercises,
  renameExercise,
} from "../repositories/exercises";
import { listNotes, saveNote } from "../repositories/exerciseNotes";
import { listMuscles, saveMuscles } from "../repositories/exerciseMuscles";
import { historyExerciseNames } from "../repositories/stats";
import { getSplit } from "../repositories/split";
import { NotFound, Conflict } from "../errors";

export const exercisesRouter = Router();
exercisesRouter.use(requireAuth);

const dayTypeQuery = z.object({ day_type: z.coerce.number().int().positive() });

exercisesRouter.get("/", validate({ query: dayTypeQuery }), async (req, res, next) => {
  try {
    const { day_type } = req.query as unknown as z.infer<typeof dayTypeQuery>;
    res.json(await listExercises(req.userId, day_type));
  } catch (err) {
    next(err);
  }
});

const addBody = z.object({
  day_type: z.number().int().positive(),
  exercise_name: z.string().trim().min(1).max(80),
});

exercisesRouter.post("/", validate({ body: addBody }), async (req, res, next) => {
  try {
    const { day_type, exercise_name } = req.body as z.infer<typeof addBody>;

    // Same-day duplicates are blocked (workout_sets is UNIQUE per session and name); across days they are one.
    const existing = await listExercises(req.userId, day_type);
    if (existing.some((e) => e.exercise_name.toLowerCase() === exercise_name.toLowerCase())) {
      next(new Conflict("That exercise is already on this day"));
      return;
    }

    res.status(201).json(await addExercise(req.userId, day_type, exercise_name));
  } catch (err) {
    next(err);
  }
});

const undoBody = addBody.extend({ sort_order: z.number().int().min(0).max(30000) });

/** Undo: back at its old position, where POST / would append it. */
exercisesRouter.post("/undo-delete", validate({ body: undoBody }), async (req, res, next) => {
  try {
    const { day_type, exercise_name, sort_order } = req.body as z.infer<typeof undoBody>;
    const existing = await listExercises(req.userId, day_type);
    if (existing.some((e) => e.exercise_name.toLowerCase() === exercise_name.toLowerCase())) {
      next(new Conflict("That exercise is already on this day"));
      return;
    }
    res.status(201).json(await putBackExercise(req.userId, day_type, exercise_name, sort_order));
  } catch (err) {
    next(err);
  }
});

/** Every template row across all days, for the rename sheet's merge hint; declared before any "/:id" route. */
exercisesRouter.get("/names", async (req, res, next) => {
  try {
    res.json(await listAllExerciseNames(req.userId));
  } catch (err) {
    next(err);
  }
});

exercisesRouter.get("/notes", async (req, res, next) => {
  try {
    res.json(await listNotes(req.userId));
  } catch (err) {
    next(err);
  }
});

const noteBody = z.object({ exercise_name: z.string().trim().min(1).max(80), note: z.string().trim().max(NOTE_MAX) });

/** Blank removes it. The exercise needn't be in the split: sets outlive the template, and so does its note. */
exercisesRouter.put("/notes", validate({ body: noteBody }), async (req, res, next) => {
  try {
    await saveNote(req.userId, req.body as z.infer<typeof noteBody>);
    res.sendStatus(204);
  } catch (err) {
    next(err);
  }
});

exercisesRouter.get("/muscles", async (req, res, next) => {
  try {
    res.json(await listMuscles(req.userId));
  } catch (err) {
    next(err);
  }
});

const muscleList = z.array(z.enum(MUSCLES));

const muscleBody = z.object({
  exercise_name: noteBody.shape.exercise_name,
  works: z
    .object({ main: muscleList, also: muscleList })
    // Named twice, its sets would count twice.
    .refine(({ main, also }) => new Set([...main, ...also]).size === main.length + also.length, "A muscle is named twice")
    .nullable(),
});

/** null removes it, back to the guess from the name; two empty lists keep the exercise off the map. */
exercisesRouter.put("/muscles", validate({ body: muscleBody }), async (req, res, next) => {
  try {
    await saveMuscles(req.userId, req.body as z.infer<typeof muscleBody>);
    res.sendStatus(204);
  } catch (err) {
    next(err);
  }
});

exercisesRouter.delete(
  "/:id",
  validate({ params: z.object({ id: z.string().uuid() }) }),
  async (req, res, next) => {
    try {
      const ok = await deleteExercise(req.userId, req.params.id!);
      if (!ok) {
        next(new NotFound("Exercise not found"));
        return;
      }
      res.sendStatus(204);
    } catch (err) {
      next(err);
    }
  },
);

const reorderBody = z.object({
  day_type: z.number().int().positive(),
  // Bounded: each id is one UPDATE in reorderExercises.
  ordered_ids: z.array(z.string().uuid()).min(1).max(200),
});

exercisesRouter.post("/reorder", validate({ body: reorderBody }), async (req, res, next) => {
  try {
    const { day_type, ordered_ids } = req.body as z.infer<typeof reorderBody>;
    res.json(await reorderExercises(req.userId, day_type, ordered_ids));
  } catch (err) {
    next(err);
  }
});

const renameBody = z.object({
  old_name: z.string().trim().min(1).max(80),
  day_type: z.number().int().positive(),
  new_name: z.string().trim().min(1).max(80),
});

exercisesRouter.post("/rename", validate({ body: renameBody }), async (req, res, next) => {
  try {
    const { old_name, day_type, new_name } = req.body as z.infer<typeof renameBody>;

    // Sets outlive the template, so a name only history holds merges too.
    const history = (await historyExerciseNames(req.userId)).map((exercise_name) => ({ exercise_name, day_type: 0 }));
    const rows = [...(await listAllExerciseNames(req.userId)), ...history];
    const split = await getSplit(req.userId);
    const evaluation = evaluateRename(rows, old_name, day_type, new_name, split.days.map((d) => d.day_type));

    if (evaluation.sameDayCollision) {
      next(new Conflict(
        evaluation.collisionDay === day_type
          ? "Another exercise on this day already uses that name"
          : `${getDayName(split, evaluation.collisionDay!)} already has an exercise with that name`,
      ));
      return;
    }

    // Renaming onto another exercise's name merges them; adopt its exact casing or the merge splits by case.
    const finalName = evaluation.mergeWith ?? new_name;
    const merged = evaluation.mergeWith !== null;

    const result = await renameExercise(req.userId, old_name, finalName, merged);
    res.json({ ...result, merged });
  } catch (err) {
    next(err);
  }
});
