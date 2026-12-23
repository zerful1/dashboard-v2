import { cn } from "@/lib/cn";

/** A training-day filter chip: Stats' and History's. */
export const filterChip = (on: boolean) =>
  cn(
    "shrink-0 rounded-full px-3 py-1.5 text-xs font-medium",
    // Tinted, not filled: a filter is a selection within a set.
    on ? "border border-transparent bg-accent/10 text-accent" : "border border-edge text-muted",
  );
