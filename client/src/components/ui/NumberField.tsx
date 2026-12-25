import type { Limit } from "@dashboard/shared";
import { cn } from "@/lib/cn";
import { refusal } from "@/lib/number";
import { Input } from "./Input";
import { Refused, refusedBy } from "./Refused";

/** A number to write, its unit on the line and in its spoken name, and under it why what is typed can't be saved. */
export function NumberField({ id, label, name, unit, value, onChange, limit, className = "pr-12", unitClassName }: {
  id: string;
  label: string;
  /** Spoken instead of the label and unit. */
  name?: string;
  unit: string;
  value: string;
  onChange: (value: string) => void;
  limit: Limit;
  className?: string;
  unitClassName?: string;
}) {
  const why = refusal(value, limit, unit);
  return (
    <div className="min-w-0 space-y-1">
      <label htmlFor={id} className="lbl block">
        {label}
      </label>
      <div className="relative">
        <Input
          id={id}
          aria-label={name ?? `${label} (${unit})`}
          inputMode={limit.whole ? "numeric" : "decimal"}
          autoComplete="off"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={className}
          {...refusedBy(`${id}-why`, why)}
        />
        <span aria-hidden="true" className={cn("pointer-events-none absolute right-0 bottom-3 text-muted", unitClassName)}>
          {unit}
        </span>
      </div>
      <Refused id={`${id}-why`}>{why}</Refused>
    </div>
  );
}
