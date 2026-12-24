import type { ReactNode } from "react";

/** The right-hand end of a desktop page's title line, level with its name. */
export function Band({ children }: { children: ReactNode }) {
  return (
    <div className="absolute top-0 right-(--m) flex h-[calc(var(--ts)*0.73+58px)] items-end gap-8 pb-[26px] leading-none whitespace-nowrap">{children}</div>
  );
}
