import { useRef, useState, type ReactNode } from "react";
import { useMouse } from "@/hooks/useWide";
import { cn } from "@/lib/cn";

/** A native date input laid transparently over words. A finger taps the input itself, as iOS rejects showPicker(). With a
 *  mouse or a keyboard a button opens its calendar: the input's own day, month and year are stops that can't be seen. */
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
  const mouse = useMouse();
  // A box someone tapped keeps the focus once its calendar has gone, and the ring with it.
  const [tapped, setTapped] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const name = `Change date — currently ${now}`;
  const open = () => {
    try {
      input.current!.showPicker();
    } catch {
      // Too old a browser to ask: the day, month and year can still be typed.
      input.current!.focus();
    }
  };
  return (
    <span
      className={cn(
        "relative decoration-1 underline-offset-[6px] hover:underline",
        // What takes the focus can't be seen, so the ring is on the words.
        !tapped && "has-[:focus-visible]:outline-hidden has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-bg",
        className,
      )}
    >
      {/* Decorative: the control below carries the accessible name. */}
      <span aria-hidden="true" className="contents">
        {children}
      </span>
      <input
        ref={input}
        type="date"
        value={date}
        max={today}
        onPointerDown={() => setTapped(true)}
        onBlur={() => setTapped(false)}
        {...(mouse ? { tabIndex: -1, "aria-hidden": true } : { "aria-label": name })}
        onChange={(e) => {
          // A cleared picker fires a change with ""; ignore it so an empty value never reaches the API.
          if (e.target.value) onDate(e.target.value);
        }}
        // Transparent, on top, full size so it receives the tap; NOT pointer-events-none.
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      />
      {mouse && (
        <button
          type="button"
          aria-label={name}
          aria-haspopup="dialog"
          onClick={open}
          className="absolute inset-0 h-full w-full cursor-pointer outline-hidden"
        />
      )}
    </span>
  );
}
