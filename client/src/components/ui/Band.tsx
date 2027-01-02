import type { ReactNode } from "react";

/** The right-hand end of a desktop page's title line, level with its name; smaller below xl, to leave the name room. */
export function Band({ children }: { children: ReactNode }) {
  return (
    <div className="absolute top-0 right-(--m) flex h-[calc(var(--ts)*0.73+58px)] items-end gap-8 pb-[26px] leading-none whitespace-nowrap max-xl:[&_.figure]:text-[56px] max-xl:[&_.place]:text-[1.75rem]">{children}</div>
  );
}
