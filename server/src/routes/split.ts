import { Router } from "express";
import type { z } from "zod";
import { requireAuth } from "../middleware/requireAuth";
import { validate } from "../middleware/validate";
import { getSplit, saveSplit } from "../repositories/split";
import { splitConfig } from "../validation";
import { route } from "./route";

export const splitRouter = Router();
splitRouter.use(requireAuth);

splitRouter.get("/", route(async (req, res) => {
  res.json(await getSplit(req.userId));
}));

splitRouter.put("/", validate({ body: splitConfig }), route(async (req, res) => {
  res.json(await saveSplit(req.userId, req.body as z.infer<typeof splitConfig>));
}));
