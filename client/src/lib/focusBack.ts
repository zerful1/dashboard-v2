/** An element and everything it is in, nearest first: where the focus can go once it has gone. */
export function wayBack(from: HTMLElement | null): HTMLElement[] {
  const way: HTMLElement[] = [];
  for (let at = from; at && at !== document.body; at = at.parentElement) way.push(at);
  return way;
}

/** Gives the focus to the first of them still on the page, and not put aside there: that couldn't take it. */
export function focusBack(way: readonly HTMLElement[]): void {
  const to = way.find((at) => at.isConnected && !at.closest("[hidden], [inert]"));
  // A place to carry on from, not something to press, so no ring is drawn round it.
  if (to && to !== way[0]) [to.tabIndex, to.style.outline] = [-1, "none"];
  to?.focus({ preventScroll: true });
}

/** A ref for the heading of what a button opened, when the button goes: the focus is lost with it, and what it opened stands above. */
export function takesFocus(heading: HTMLElement | null): void {
  if (document.activeElement === document.body) heading?.focus({ preventScroll: true });
}
