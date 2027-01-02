import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";

/** The empty space in the open sheet's bottom bar; undefined outside a sheet, null until the bar is drawn. */
export const SheetBar = createContext<HTMLElement | null | undefined>(undefined);

/**
 * Puts a sheet's action in its bottom bar, by the thumb; outside a sheet it stays where it is written.
 * The button leaves its form's markup, so a submit button needs `form="the form's id"`.
 */
export function SheetAction({ pinned = false, children }: { /** Outside a sheet, it stays in sight at the foot of whatever scrolls. */ pinned?: boolean; children: ReactNode }) {
  const bar = useContext(SheetBar);
  if (bar === undefined) return pinned ? <div className="sticky bottom-0 z-[1] bg-bg pt-1">{children}</div> : <>{children}</>;
  return bar && createPortal(children, bar);
}
