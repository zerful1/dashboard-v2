import type { RequestHandler } from "express";
import type { z, ZodTypeAny } from "zod";
import { BadRequest } from "../errors";

interface Schemas {
  body?: ZodTypeAny;
  params?: ZodTypeAny;
  query?: ZodTypeAny;
}

/** A field as a person would call it: `weight_kg` is "Weight". */
function nameOf(path: readonly PropertyKey[]): string {
  const field = path.filter((p) => typeof p === "string").at(-1) ?? "request";
  const words = field.replace(/_(kg|g|cm|miles|minutes)$/, "").replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** What was wrong, for a check with no words of its own. A toast shows it, so it names the field and the limit. */
const say: z.core.$ZodErrorMap = (issue) => {
  const name = nameOf(issue.path ?? []);
  if (issue.code === "invalid_type") {
    if (issue.input === undefined) return `${name} is missing`;
    if (issue.expected === "int") return `${name}: whole numbers only`;
    if (issue.expected === "number") return `${name}: numbers only`;
  }
  const letters = "origin" in issue && issue.origin === "string" ? " characters" : "";
  if (issue.code === "too_big") return `${name}: up to ${issue.maximum.toLocaleString("en-GB")}${letters}`;
  if (issue.code === "too_small") {
    if (issue.origin !== "number") return issue.minimum === 1 ? `${name} is empty` : `${name}: at least ${issue.minimum}${letters}`;
    return `${name}: ${issue.inclusive ? `${issue.minimum} or more` : `above ${issue.minimum}`}`;
  }
  return `${name}: not understood`;
};

/** Validate request parts at the route boundary, replacing the raw value with the parsed one. */
export function validate(schemas: Schemas): RequestHandler {
  return (req, _res, next) => {
    for (const key of ["body", "params", "query"] as const) {
      const schema = schemas[key];
      if (!schema) continue;

      const result = schema.safeParse(req[key], { error: say });
      if (!result.success) {
        const details: Record<string, string> = {};
        for (const issue of result.error.issues) {
          details[issue.path.join(".") || key] = issue.message;
        }
        next(new BadRequest(result.error.issues[0]!.message, details));
        return;
      }

      // defineProperty: Express 4 defines req.query as a getter-only property, so assignment silently fails.
      Object.defineProperty(req, key, { value: result.data, writable: true, configurable: true });
    }
    next();
  };
}
