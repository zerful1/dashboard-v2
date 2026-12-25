import type { ReactNode } from "react";
import { Problem } from "@/components/ui/Problem";

/** Part of the day that didn't load: a stop on its road, in line with the others. */
export function ProblemStop({ children, onRetry }: { children: ReactNode; onRetry: () => void }) {
  return (
    <div className="relative py-3 pl-[9.5px]">
      <Problem onRetry={onRetry}>{children}</Problem>
    </div>
  );
}
