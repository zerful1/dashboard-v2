import { cn } from "@/lib/cn";

/** The dotted line that leads the eye from a name to its figure, as in an atlas's index. Goes in a baseline-aligned row. */
export function Dots({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn("mx-2 min-w-4 flex-1 self-end border-b-2 border-dotted border-dim mb-[0.35em]", className)} />;
}
