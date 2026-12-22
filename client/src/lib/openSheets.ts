import { useEffect, useRef } from "react";

/** The sheets open now, in the order they opened: a router allows one blocker, so AppLayout's asks here. */
const open: { close: () => void }[] = [];

export const anySheetOpen = () => open.length > 0;

/** Closes the sheet on top, the one Back is aimed at. */
export const closeTopSheet = () => open[open.length - 1]?.close();

/** Lists a sheet while it is open; no router needed, so a sheet still renders on its own in a test. */
export function useOpenSheet(isOpen: boolean, onClose: () => void): void {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    if (!isOpen) return;
    const entry = { close: () => close.current() };
    open.push(entry);
    return () => {
      open.splice(open.indexOf(entry), 1);
    };
  }, [isOpen]);
}
