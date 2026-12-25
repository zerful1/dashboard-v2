/** The one place on the page a screen reader reads out from (components/ui/Announcer.tsx). */
export const ANNOUNCER = "announcer";

/** Says something the screen only shows, such as a figure that has changed. */
export function announce(text: string): void {
  const at = document.getElementById(ANNOUNCER);
  if (!at) return;
  // Emptied first, or the same words a second time are no change and go unsaid.
  at.textContent = "";
  setTimeout(() => void (at.textContent = text), 50);
}
