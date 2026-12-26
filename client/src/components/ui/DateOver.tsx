import { useRef, type ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Keys that would change a date. */
const CHANGES = /^(\d|ArrowUp|ArrowDown|PageUp|PageDown|Home|End|Backspace|Delete)$/;

/** A native date input laid transparently over words; it must stay directly tappable, as iOS rejects showPicker(). */
export function DateOver({ date, onDate, today, now, className, children }: {
  date: string;
  onDate: (d: string) => void;
  /** The last day that can be picked. */
  today: string;
  /** The current date in words, for the control's name. */
  now: string;
  className?: string;
  children: ReactNode;
}) {
  // Focused by a mouse, the input's segments can't be seen, so typing there must not change them.
  const byMouse = useRef(false);
  return (
    <span
      className={cn(
        "relative decoration-1 underline-offset-[6px] hover:underline",
        // The input is opacity-0, which hides its own ring, so keyboard focus shows on the words instead.
        "has-[:focus-visible]:outline-hidden has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-bg",
        className,
      )}
    >
      {/* Decorative: the input below carries the accessible name. */}
      <span aria-hidden="true" className="contents">
        {children}
      </span>
      <input
        type="date"
        value={date}
        max={today}
        aria-label={`Change date — currently ${now}`}
        onPointerDown={(e) => {
          byMouse.current = e.pointerType === "mouse";
        }}
        onBlur={() => {
          byMouse.current = false;
        }}
        onKeyDown={(e) => {
          if (byMouse.current && !e.ctrlKey && !e.metaKey && !e.altKey && CHANGES.test(e.key)) e.preventDefault();
        }}
        // A desktop opens the calendar only from its own icon, which can't be seen here. A finger's tap opens it anyway.
        onClick={(e) => {
          if (!byMouse.current) return;
          try {
            e.currentTarget.showPicker?.();
          } catch {
            // Refused: its own icon, at the far end, still opens it.
          }
        }}
        onChange={(e) => {
          // A cleared picker fires a change with ""; ignore it so an empty value never reaches the API.
          if (e.target.value) onDate(e.target.value);
        }}
        // Transparent, on top, full size so it receives the tap; NOT pointer-events-none.
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      />
    </span>
  );
}
