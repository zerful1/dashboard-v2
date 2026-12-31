import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useOpenSheet } from "@/lib/openSheets";
import { cn } from "@/lib/cn";
import { focusBack, wayBack } from "@/lib/focusBack";
import { lastTap } from "@/lib/lastTap";
import { useMotionSafe } from "@/lib/motion";
import { useWide } from "@/hooks/useWide";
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

/** Where something is edited: the whole screen on a phone, a panel from the right on a desktop. */
export function Sheet({ open, onClose, title, children }: Props) {
  const safe = useMotionSafe();
  const wide = useWide();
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
      const at = document.activeElement;
      // A toast over the sheet (Alt+T) keeps its focus, or the keyboard could never reach its Undo.
      if (at?.closest("[data-sonner-toaster]")) return;
      if (!first || !last) {
        // Nothing to move to: stay on the sheet rather than fall behind it.
        e.preventDefault();
      } else if (!panel.current.contains(at) || at === panel.current) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && at === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && at === last) {
        e.preventDefault();
        first.focus();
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

  // A phone goes in through what was tapped; a desktop keeps the page and brings a panel in from the right.
  const from = wide ? { x: safe ? 60 : 0, opacity: 0 } : { scale: safe ? 0.7 : 1, opacity: 0 };
  const tap = lastTap();
  const origin = wide || !tap ? "50% 50%" : `${tap.x}px ${tap.y}px`;

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            className="visible fixed inset-0 z-40 bg-black/70"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: safe ? 0.16 : 0 }}
            onClick={onClose}
          />
          <motion.div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            // Focusable by script only, as the place focus lands on opening.
            tabIndex={-1}
            // Visible even inside a block that is held back while its page fills in (fill-down).
            className="no-halo visible fixed inset-x-0 top-0 z-50 flex h-[var(--seen,100dvh)] flex-col bg-bg text-left outline-hidden
                       lg:left-auto lg:w-[min(540px,48vw)] lg:border-l lg:border-accent"
            style={{ transformOrigin: origin }}
            initial={from}
            animate={{ x: 0, scale: 1, opacity: 1 }}
            exit={from}
            transition={{ duration: safe ? 0.22 : 0, ease: [0.2, 0.8, 0.2, 1] }}
          >
            <div className="relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-5 pt-[max(14px,env(safe-area-inset-top))] pb-6 lg:px-9 lg:pt-[30px]">
              <h2 className={cn("place pb-3 text-balance [overflow-wrap:anywhere] lg:pr-12 lg:pb-[22px]", title.length > 20 ? "text-[1.4375rem] lg:text-[1.75rem]" : "text-[34px] lg:text-[40px]")}>
                {title}
              </h2>
              <SheetBar.Provider value={bar}>{children}</SheetBar.Provider>
            </div>
            {/* The sheet's action, then Close last in the order: by the thumb on a phone, the usual cross on a desktop. */}
            <div className="flex flex-row-reverse gap-2.5 border-t border-edge px-5 pt-3 pb-[calc(env(safe-area-inset-bottom)+14px)] lg:px-9 lg:pb-[30px] lg:has-[[data-action]:empty]:border-0 lg:has-[[data-action]:empty]:p-0">
              <div ref={setBar} data-action className="flex min-w-0 flex-1 items-center gap-2.5 *:[&.block-action]:min-h-16 *:[&.block-action]:flex-1" />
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
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
