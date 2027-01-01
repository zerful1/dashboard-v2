import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useOpenSheet } from "@/lib/openSheets";
import { dropSecondTap } from "@/lib/doubleTap";
import { focusBack, wayBack } from "@/lib/focusBack";
import { lastTap } from "@/lib/lastTap";
import { useMotionSafe } from "@/lib/motion";
import { SheetBar } from "./SheetAction";

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}

/** What Tab can land on inside the sheet. */
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** How long it takes to come and go (`sheet` in styles.css). */
const SHEET_MS = 220;

/** Where something is edited: the whole screen on a phone, a panel from the right on a desktop. */
export function Sheet({ open, onClose, title, children }: Props) {
  const safe = useMotionSafe();
  // So Back closes it (layout/useBackClosesSheet.ts).
  useOpenSheet(open, onClose);
  const panel = useRef<HTMLDivElement>(null);
  const [bar, setBar] = useState<HTMLElement | null>(null);

  // aria-modal: focus moves to the sheet on open and back on close; the opener is read in render.
  const opener = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);
  if (open && !wasOpen.current) {
    const focused = document.activeElement;
    // Safari leaves focus on the page after a click, so there the button pressed is the opener.
    opener.current = focused instanceof HTMLElement && focused !== document.body ? focused : (lastTap()?.on ?? null);
  }
  useEffect(() => {
    wasOpen.current = open;
    if (!open) return;
    // A row can be gone by the time its sheet closes.
    const back = wayBack(opener.current);
    const el = panel.current;
    // While it fades out it takes no focus: a toast gives it back to a row in here, and it went with the row.
    el?.removeAttribute("inert");
    if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true });
    return () => {
      el?.setAttribute("inert", "");
      dropSecondTap();
      focusBack(back);
    };
  }, [open]);

  // Escape closes, Tab stays inside, and the page behind must not scroll.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key !== "Tab" || !panel.current) return;
      const root = panel.current;
      // jsdom has no layout, so the rendered-box check only counts when the panel has one.
      const hasLayout = root.getClientRects().length > 0;
      const stops = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (n) =>
          n.tabIndex >= 0 &&
          !n.closest("[hidden], [inert]") &&
          !n.closest("fieldset:disabled") &&
          (!hasLayout || n.getClientRects().length > 0),
      );
      const first = stops[0];
      const last = stops[stops.length - 1];
      const at = document.activeElement as HTMLElement;
      // What a toast over the sheet offers comes after the sheet's own, or a deleted set's Undo is out of reach.
      const offers = [...document.querySelectorAll<HTMLElement>("[data-sonner-toaster] button")];
      const round = [...stops, ...offers];
      const i = round.indexOf(at);
      if (!first || !last) {
        // Nothing to move to: stay on the sheet rather than fall behind it.
        e.preventDefault();
      } else if (offers.includes(at) || at === (e.shiftKey ? first : last)) {
        e.preventDefault();
        round.at((i + (e.shiftKey ? -1 : 1)) % round.length)!.focus();
      } else if (at === root || !(root.contains(at) || at.closest("[data-sonner-toaster]"))) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  // The keyboard covers the page on an iPhone without resizing it, so the sheet follows the part still in sight.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!open || !vv) return;
    // Times the scale: a pinch zoom shrinks the height in sight too, and the sheet must not follow that.
    const fit = () => panel.current?.style.setProperty("--seen", `${Math.round(vv.height * vv.scale)}px`);
    fit();
    vv.addEventListener("resize", fit);
    return () => vv.removeEventListener("resize", fit);
  }, [open]);

  // Still there while it goes, with what it held: whoever opened it has often let go of that by then.
  const [there, setThere] = useState(open);
  if (open && !there) setThere(true);
  useEffect(() => {
    if (open || !there) return;
    const gone = setTimeout(() => setThere(false), safe ? SHEET_MS : 0);
    return () => clearTimeout(gone);
  }, [open, there, safe]);
  const tap = lastTap();
  const held = useRef({ title, children, from: "50% 50%" });
  if (open) held.current = { title, children, from: tap ? `${tap.x}px ${tap.y}px` : "50% 50%" };
  const { title: heading, children: inside, from } = held.current;

  if (!there) return null;
  return (
    <>
      <div data-closing={open ? undefined : ""} className="sheet-ground visible fixed inset-0 z-40 bg-black/70" onClick={onClose} />
      <div
        ref={panel}
        role="dialog"
        // Off while a toast has an Undo to offer (keepFocus).
        aria-modal="true"
        aria-label={heading}
        data-closing={open ? undefined : ""}
        // Focusable by script only, as the place focus lands on opening.
        tabIndex={-1}
        // Visible even inside a block that is held back while its page fills in (fill-down).
        className="sheet no-halo visible fixed inset-x-0 top-0 z-50 flex h-[var(--seen,100dvh)] flex-col bg-bg text-left outline-hidden
                   lg:left-auto lg:w-[min(540px,48vw)] lg:border-l lg:border-accent"
        style={{ "--from": from } as CSSProperties}
      >
        <div className="relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-side pt-[max(14px,env(safe-area-inset-top))] pb-6 lg:px-9 lg:pt-[30px]">
          {/* As large as fits on one line, down to a size where two are better. */}
          <h2
            className="place pb-3 text-[length:clamp(1.4375rem,var(--fits),2.125rem)] text-balance [overflow-wrap:anywhere] [--fits:calc((100vw-40px)/var(--ems))] lg:pr-12 lg:pb-[22px] lg:text-[length:clamp(1.75rem,var(--fits),2.5rem)] lg:[--fits:calc((min(540px,48vw)-120px)/var(--ems))]"
            style={{ "--ems": heading.length * 0.7 } as CSSProperties}
          >
            {heading}
          </h2>
          <SheetBar.Provider value={bar}>{inside}</SheetBar.Provider>
        </div>
        {/* The sheet's action, then Close last in the order: by the thumb on a phone, the usual cross on a desktop. */}
        <div className="flex flex-row-reverse gap-2.5 large-text:items-end border-t border-edge px-side pt-3 pb-[calc(env(safe-area-inset-bottom)+14px)] lg:px-9 lg:pb-[30px] lg:has-[[data-action]:empty]:border-0 lg:has-[[data-action]:empty]:p-0">
          <div ref={setBar} data-action className="flex min-w-0 flex-1 items-center gap-2.5 large-text:flex-wrap *:[&.block-action]:min-h-16 *:[&.block-action]:flex-1" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid h-16 w-[58px] shrink-0 place-items-center border border-edge lg:absolute lg:top-6 lg:right-6 lg:z-20 lg:h-11 lg:w-11 lg:border-0 lg:bg-bg lg:text-muted lg:hover:text-text"
          >
            <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true" className="lg:hidden">
              <path d="M8 1v7H1M14 1v7h7M8 21v-7H1M14 21v-7h7" />
            </svg>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true" className="hidden lg:block">
              <path d="M1 1l14 14M15 1L1 15" />
            </svg>
          </button>
        </div>
      </div>
    </>
  );
}
