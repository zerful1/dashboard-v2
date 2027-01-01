/** The key pressed, or nothing when it is held with one that makes it the browser's: Alt and Left goes back a page. */
export const plainKey = (e: Pick<KeyboardEvent, "key" | "altKey" | "ctrlKey" | "metaKey">): string =>
  e.altKey || e.ctrlKey || e.metaKey ? "" : e.key;
