import type { Goal, Projection } from "@dashboard/shared";
import { dayMonth } from "@/lib/dates";
import { signed } from "./format";

/** One honest sentence per projection status; a projected one also has the rate that gives its date. */
export function projectionText(p: Projection, kind: Goal["kind"], today: string): { text: string; rate?: string } {
  switch (p.status) {
    case "projected":
      // Dates round down to their Monday, so one later this week would read as already past.
      return { text: p.date <= today ? "this week" : `around ${dayMonth(p.date, today)}`, rate: `${signed(p.ratePerWeek, 1)} kg a week` };
    case "reached":
      return { text: "Reached" };
    case "not-enough-data":
      return { text: `Not enough data yet (${p.have} of ${p.need} ${kind === "weight" ? "weigh-ins" : "sessions"})` };
    case "away":
      return { text: `Trending away from this goal (${signed(p.ratePerWeek, 1)} kg a week)` };
    case "flat":
      return { text: "Flat at this rate" };
    case "over-a-year":
      return { text: "Over a year away at this rate" };
  }
}
