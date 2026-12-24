import { Check } from "lucide-react";
import { cn } from "@/lib/cn";

/** A done mark: a white circle once done, an empty ring until then (a faint tick read as half done). */
export function Tick({ done, className, ...rest }: { done: boolean; className?: string; "data-leaf"?: boolean }) {
  return (
    <span
      {...rest}
      data-part="mark"
      className={cn(
        "relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-[1.5px] transition-colors",
        done ? "border-accent bg-accent text-bg" : "border-muted bg-bg",
        className,
      )}
    >
      {done && <Check size={14} strokeWidth={3} aria-hidden />}
    </span>
  );
}
