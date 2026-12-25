import type { RequestHandler } from "express";
import { Forbidden } from "../errors";

const READS = new Set(["GET", "HEAD", "OPTIONS"]);

/** SameSite holds the cookie back from another site's form, yet the answer's Set-Cookie still counts, so no write from one. */
export const refuseCrossSite: RequestHandler = (req, _res, next) => {
  // No header passes (older browsers, scripts). Origin isn't compared with Host, which differ behind the dev proxy.
  if (!READS.has(req.method) && req.get("Sec-Fetch-Site") === "cross-site") {
    next(new Forbidden("That request came from another site"));
    return;
  }
  next();
};
