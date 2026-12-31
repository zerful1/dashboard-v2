import { focusBack, wayBack } from "./focusBack";

let way: HTMLElement[] = [];
/** What has the focus, or had it when it was taken away. Nothing once someone has pressed elsewhere. */
export const lastFocus = (): HTMLElement | null => way[0] ?? null;

/**
 * When what had the focus is taken off the page (a deleted row, a button that gives way) or greys out, the browser drops the
 * focus to the top of the document, and Tab starts again from the menu. This gives it to the nearest thing around it that can
 * take it, and back to a button that is only grey while it saves.
 */
export function keepFocus(): () => void {
  way = [];
  let greyed: { button: HTMLElement; stand: Element | null } | null = null;
  /** A toast's time stops under a mouse. It does under the keyboard too: Undo went while it had the focus. */
  const hold = (el: EventTarget | null, type: "mousemove" | "mouseout") =>
    el instanceof Element && el.closest("[data-sonner-toaster]")?.dispatchEvent(new MouseEvent(type, { bubbles: true, relatedTarget: document.body }));
  const came = ({ target }: FocusEvent) => {
    hold(target, "mousemove");
    if (target !== greyed?.stand) greyed = null;
    // Not a toast's button: Undo goes, and the place to go back to is the one before it.
    if (target instanceof HTMLElement && !target.closest("[data-sonner-toaster]")) way = wayBack(target);
  };
  const left = ({ target, relatedTarget }: FocusEvent) => {
    if (!(relatedTarget instanceof Element && relatedTarget.closest("[data-sonner-toaster]"))) hold(target, "mouseout");
    // Someone tapped elsewhere. An element being taken away can send this too, so it is judged once that is done.
    if (relatedTarget === null) queueMicrotask(() => target === way[0] && way[0]?.isConnected && document.hasFocus() && (way = []));
  };
  const check = () => {
    const at = document.activeElement;
    if (greyed && at === greyed.stand && !greyed.button.matches(":disabled")) return greyed.button.focus({ preventScroll: true });
    const had = way[0];
    if (!had) return;
    // A grey button keeps the focus until the browser next draws.
    const grey = had.matches(":disabled");
    if (at !== document.body && !(grey && at === had)) return;
    if (grey || !had.isConnected) focusBack(way);
    if (grey) greyed = { button: had, stand: document.activeElement };
  };
  const watch = new MutationObserver(check);
  document.addEventListener("focusin", came);
  document.addEventListener("focusout", left);
  watch.observe(document.body, { childList: true, subtree: true, attributeFilter: ["disabled"] });
  return () => {
    document.removeEventListener("focusin", came);
    document.removeEventListener("focusout", left);
    watch.disconnect();
  };
}
