import type { CSSProperties } from "react";
import { cn } from "@/lib/cn";

/** A stop on the day's road: still to come, passed, or where you are. HomeRoad finds it by `data-node`. */
export function Node({ state = "ahead", className, style }: {
  state?: "ahead" | "passed" | "here" | "joint";
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <i
      data-node={state}
      aria-hidden="true"
      style={style}
      className={cn(
        "pointer-events-none absolute -translate-1/2 rounded-full bg-bg",
        state === "ahead" && "h-[15px] w-[15px] border-[1.5px] border-muted",
        state === "passed" && "h-[15px] w-[15px] border-[1.5px] border-accent bg-accent",
        state === "here" && "h-[27px] w-[27px] border-[1.5px] border-accent after:absolute after:inset-1.5 after:rounded-full after:bg-accent",
        state === "joint" && "h-[7px] w-[7px] bg-muted",
        className,
      )}
    />
  );
}
