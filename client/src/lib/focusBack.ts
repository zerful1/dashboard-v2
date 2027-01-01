/** One row of a list. `data-row` is for a row that isn't marked up as one. */
const ROW = "li, tr, [role=listitem], [data-row]";

/** An element and everything it is in, nearest first: where the focus can go once it has gone. After a row come the rows on
 *  either side of it, since a deleted one left the focus on the whole list, and the next Tab went to the top of it. */
export function wayBack(from: HTMLElement | null): HTMLElement[] {
  const way: HTMLElement[] = [];
  for (let at = from; at && at !== document.body; at = at.parentElement) {
    way.push(at);
    if (at.matches(ROW)) way.push(...[at.nextElementSibling, at.previousElementSibling].filter((n) => n instanceof HTMLElement && n.matches(ROW)) as HTMLElement[]);
  }
  return way;
}

/** Where the focus was last put for want of what had it. */
let stand: HTMLElement | null = null;

/** Whether the focus is on nothing anyone chose: lost to the page, or put on such a place. */
export const adrift = (): boolean => document.activeElement === document.body || document.activeElement === stand;

/** Gives the focus to the first of them that can take it: still on the page, not put aside there, and not greyed out. */
export function focusBack(way: readonly HTMLElement[]): void {
  const left = way.find((at) => at.isConnected && !at.matches(":disabled") && !at.closest("[hidden], [inert]"));
  // A link's page may have been left for the one it led to, and even built afresh since: its place is that page, not the box
  // round the one put aside.
  const gone = way[0]?.closest("[data-panel][inert]") || (left !== way[0] && left?.querySelector("[data-panel]"));
  const to = (gone && document.querySelector<HTMLElement>("[data-panel]:not([inert]) [data-page]")) || left;
  if (to && to !== way[0]) {
    stand = to;
    // A place to carry on from, not something to press, so no ring is drawn round it: only round a row, to show which.
    if (!to.matches(ROW)) to.style.outline = "none";
    if (to.tabIndex < 0) to.tabIndex = -1;
  }
  to?.focus({ preventScroll: true });
}

/** A ref for the heading of what a button opened, when the button goes: the focus is lost with it, and what it opened stands above. */
export function takesFocus(heading: HTMLElement | null): void {
  if (adrift()) heading?.focus({ preventScroll: true });
}
