import { focusBack, wayBack } from "./focusBack";

let way: HTMLElement[] = [];
/** What has the focus, or had it when it was taken away. Nothing once someone has pressed elsewhere. */
export const lastFocus = (): HTMLElement | null => way[0] ?? null;

/**
 * When what had the focus is taken off the page (a deleted row, a button that gives way), the browser drops the focus to the
 * top of the document, and Tab starts again from the menu. This gives it to the nearest thing around it that is still there.
 */
export function keepFocus(): () => void {
  way = [];
  const came = ({ target }: FocusEvent) => {
    // Not a toast's button: Undo goes, and the place to go back to is the one before it.
    if (target instanceof HTMLElement && !target.closest("[data-sonner-toaster]")) way = wayBack(target);
  };
  const left = ({ target, relatedTarget }: FocusEvent) => {
    // Someone tapped elsewhere. An element being taken away can send this too, so it is judged once that is done.
    if (relatedTarget === null) queueMicrotask(() => target === way[0] && way[0]?.isConnected && document.hasFocus() && (way = []));
  };
  const check = () => {
    if (way[0] && !way[0].isConnected && document.activeElement === document.body) focusBack(way);
  };
  const watch = new MutationObserver(check);
  document.addEventListener("focusin", came);
  document.addEventListener("focusout", left);
  watch.observe(document.body, { childList: true, subtree: true });
  return () => {
    document.removeEventListener("focusin", came);
    document.removeEventListener("focusout", left);
    watch.disconnect();
  };
}
