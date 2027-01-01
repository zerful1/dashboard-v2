import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/requireAuth";
import { validate } from "../middleware/validate";
import { searchCofid } from "../repositories/cofid";
import { lookupBarcode, searchOpenFoodFacts } from "../services/openFoodFacts";
import { findFoodByBarcode } from "../repositories/foodItems";
import { AppError, NotFound } from "../errors";
import { BARCODE, FOOD_SEARCH_MAX, type BarcodeResult, type FoodHit, type FoodSearchResult } from "@dashboard/shared";
import { route } from "./route";

export const foodRouter = Router();
foodRouter.use(requireAuth);

/** Says in the logs that a source failed. Never what was asked for: it is what someone eats. */
const sourceFailed = (source: string, err: unknown) => console.error(`[food] ${source} failed:`, err instanceof Error ? err.message : err);

const searchQuery = z.object({ q: z.string().trim().min(2).max(FOOD_SEARCH_MAX), bare: z.literal("1").optional() });

foodRouter.get("/search", validate({ query: searchQuery }), route(async (req, res) => {
  const { q, bare } = req.query as z.infer<typeof searchQuery>;
  const [off, cofid] = await Promise.allSettled([searchOpenFoodFacts(q), searchCofid(q)]);
  const hits: FoodHit[] = [];
  const warnings: string[] = [];
  // v1's order, branded then generic; hits without nutrients only on request, as older bundles read servings[0].
  if (off.status === "fulfilled") hits.push(...off.value.filter((h) => bare || h.servings.length > 0));
  else {
    sourceFailed("Open Food Facts search", off.reason);
    warnings.push("Branded foods are unavailable right now");
  }
  if (cofid.status === "fulfilled") hits.push(...cofid.value);
  else {
    sourceFailed("UK food table search", cofid.reason);
    warnings.push("The UK food table is unavailable right now");
  }
  const body: FoodSearchResult = warnings.length > 0 ? { hits, warnings } : { hits };
  res.json(body);
}));

const barcodeParams = z.object({ code: z.string().regex(BARCODE, "A barcode is 8 to 14 digits") });

// Reads only (CLAUDE.md: no GET writes), so the read-only demo can scan too.
foodRouter.get("/barcode/:code", validate({ params: barcodeParams }), route(async (req, res) => {
  const { code } = req.params as z.infer<typeof barcodeParams>;
  // The library first: a food scanned or added before comes back as saved.
  const item = await findFoodByBarcode(req.userId, code);
  if (item) {
    const body: BarcodeResult = { source: "library", item };
    res.json(body);
    return;
  }
  let hit;
  try {
    // One request even for a 12-digit UPC-A: Open Food Facts pads it itself.
    hit = await lookupBarcode(code);
  } catch (err) {
    sourceFailed("Open Food Facts barcode", err);
    throw new AppError(502, "Product lookup is unavailable right now", "bad_gateway");
  }
  if (!hit) throw new NotFound("That barcode isn't in Open Food Facts");
  const body: BarcodeResult = { source: "off", hit };
  res.json(body);
}));
