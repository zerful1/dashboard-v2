import type { SelectHTMLAttributes } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";

/** A list to choose from, with the app's own arrow: left alone, each browser draws a box of its own. */
export function Select({ box, className, ...props }: SelectHTMLAttributes<HTMLSelectElement> & {
  /** The classes of the box round it. */
  box?: string;
}) {
  return (
    <div className={cn("relative", box)}>
      <select {...props} className={cn("min-h-12 w-full appearance-none bg-bg pr-7 text-text", className)} />
      <ChevronDown size={18} aria-hidden="true" className="pointer-events-none absolute top-1/2 right-0 -translate-y-1/2" />
    </div>
  );
}
