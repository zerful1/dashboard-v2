import type { KeyboardEvent } from "react";
import { cn } from "@/lib/cn";
import { plainKey } from "@/lib/plainKey";

interface Props<T extends string> {
  tabs: readonly { id: T; label: string }[];
  /** Null while the choice is still being made (the add sheet waits for Recent). */
  value: T | null;
  onChange: (id: T) => void;
  className?: string;
}

/** Along the row, as arrow keys move in any tab list. Enter opens: some tabs ask the server, and one takes off. */
function onArrows(e: KeyboardEvent<HTMLElement>) {
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>("[role=tab]")];
  const at = all.indexOf(e.target as HTMLElement);
  const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: -1 }[plainKey(e)];
  if (to === undefined) return;
  e.preventDefault();
  all.at(to % all.length)?.focus();
}

/** Views of one page, whose block below is a `tabpanel`; choices that are not views are Buttons with `selected` and `subtle`. */
export function Tabs<T extends string>({ tabs, value, onChange, className }: Props<T>) {
  return (
    <div role="tablist" onKeyDown={onArrows} className={cn("-mx-[9px] flex flex-wrap gap-1", className)}>
      {tabs.map((t, i) => {
        const on = value === t.id;
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={on}
            // One stop for Tab: the open one.
            tabIndex={on || (value === null && i === 0) ? 0 : -1}
            onClick={() => onChange(t.id)}
            className={cn(
              "relative min-h-11 min-w-[44px] px-[9px] transition-colors",
              "after:absolute after:inset-x-[9px] after:bottom-1.5 after:border-b-2 after:border-accent after:transition-opacity",
              on ? "font-bold text-text" : "font-medium text-muted after:opacity-0 hover:text-text",
            )}
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );
}
