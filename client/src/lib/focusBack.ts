/** An element and everything it is in, nearest first: where the focus can go once it has gone. */
export function wayBack(from: HTMLElement | null): HTMLElement[] {
  const way: HTMLElement[] = [];
  for (let at = from; at && at !== document.body; at = at.parentElement) way.push(at);
  return way;
}

/** Gives the focus to the first of them still on the page. */
export function focusBack(way: readonly HTMLElement[]): void {
  const to = way.find((at) => at.isConnected);
  // A place to carry on from, not something to press, so no ring is drawn round it.
  if (to && to !== way[0]) [to.tabIndex, to.style.outline] = [-1, "none"];
  to?.focus({ preventScroll: true });
}
