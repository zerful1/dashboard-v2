/** An element and everything it is in, nearest first: where the focus can go once it has gone. */
export function wayBack(from: HTMLElement | null): HTMLElement[] {
  const way: HTMLElement[] = [];
  for (let at = from; at && at !== document.body; at = at.parentElement) way.push(at);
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
    // A place to carry on from, not something to press, so no ring is drawn round it.
    [to.tabIndex, to.style.outline] = [-1, "none"];
  }
  to?.focus({ preventScroll: true });
}

/** A ref for the heading of what a button opened, when the button goes: the focus is lost with it, and what it opened stands above. */
export function takesFocus(heading: HTMLElement | null): void {
  if (adrift()) heading?.focus({ preventScroll: true });
}
