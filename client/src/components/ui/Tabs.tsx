import { cn } from "@/lib/cn";

interface Props<T extends string> {
  tabs: readonly { id: T; label: string }[];
  /** Null while the choice is still being made (the add sheet waits for Recent). */
  value: T | null;
  onChange: (id: T) => void;
  className?: string;
}

/** Views of one page; choices that are not views are Buttons with `selected` and `subtle`. */
export function Tabs<T extends string>({ tabs, value, onChange, className }: Props<T>) {
  return (
    <div role="tablist" className={cn("-mx-[9px] flex gap-1", className)}>
      {tabs.map((t) => {
        const on = value === t.id;
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={on}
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
