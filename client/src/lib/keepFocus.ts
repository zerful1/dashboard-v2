import { focusBack, wayBack } from "./focusBack";
import { plainKey } from "./plainKey";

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
  /** The toast buttons that were already there at an earlier Tab. */
  const offered = new WeakSet<Element>();
  /** A toast stands at the end of the page, so an Undo was 44 presses of Tab away and gone in eight seconds. The first
   *  press goes to it, and the one after goes back. An open sheet sees to its own Tab. */
  const tab = (e: KeyboardEvent) => {
    if (plainKey(e) !== "Tab" || e.defaultPrevented || document.querySelector("[role=dialog]:not([inert])")) return;
    const offers = [...document.querySelectorAll<HTMLElement>("[data-sonner-toaster] button")];
    const i = offers.indexOf(document.activeElement as HTMLElement);
    const to = i >= 0 ? (offers[i + (e.shiftKey ? -1 : 1)] ?? way[0]) : e.shiftKey ? undefined : offers.find((o) => !offered.has(o));
    offers.forEach((o) => offered.add(o));
    if (!to?.isConnected) return;
    e.preventDefault();
    to.focus();
  };
  /** VoiceOver keeps to a modal sheet, and the Undo for what was deleted in one is in a toast outside it. */
  const reach = () =>
    document.querySelector("[role=dialog]:not([inert])")?.setAttribute("aria-modal", String(!document.querySelector("[data-sonner-toaster] button")));
  const watch = new MutationObserver(() => {
    check();
    reach();
  });
  document.addEventListener("focusin", came);
  document.addEventListener("focusout", left);
  document.addEventListener("keydown", tab);
  watch.observe(document.body, { childList: true, subtree: true, attributeFilter: ["disabled"] });
  return () => {
    document.removeEventListener("focusin", came);
    document.removeEventListener("focusout", left);
    document.removeEventListener("keydown", tab);
    watch.disconnect();
  };
}
