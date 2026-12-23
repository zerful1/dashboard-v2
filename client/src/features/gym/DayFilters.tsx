import { Button } from "@/components/ui/Button";

/** The training days as words, the chosen one wide and white: Stats' and History's filter. */
export function DayFilters({ names, value, onChange }: {
  names: string[];
  /** Null is All. */
  value: string | null;
  onChange: (name: string | null) => void;
}) {
  return (
    <div role="group" aria-label="Training day" className="-mx-[9px] flex flex-wrap">
      {[null, ...names].map((name) => (
        <Button key={name ?? ""} type="button" variant={value === name ? "selected" : "subtle"} aria-pressed={value === name} onClick={() => onChange(name)} className="px-[9px]">
          {name ?? "All"}
        </Button>
      ))}
    </div>
  );
}
