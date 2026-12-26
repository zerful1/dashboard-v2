import { useRef, useState, type FormEvent } from "react";
import type { BodyWeightEntry } from "@dashboard/shared";
import { Button } from "@/components/ui/Button";
import { Refused, refusedBy } from "@/components/ui/Refused";
import type { useWeights } from "@/hooks/useWeights";
import { cn } from "@/lib/cn";
import { parseWeighIn, weighInHint, weighInRefusal } from "./weighIn";

/** A desktop's weigh-in for today, in the page itself. A failed save keeps what was typed. */
export function QuickWeighIn({ today, latest, existing, save }: {
  today: string;
  latest: number | null;
  /** Today's weigh-in, if there is one: this then corrects it, and keeps its note. */
  existing: BodyWeightEntry | null;
  save: ReturnType<typeof useWeights>["saveWeight"];
}) {
  const [kg, setKg] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const parsed = parseWeighIn(kg);
  const why = weighInRefusal(kg);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!kg.trim()) field.current?.focus();
    if (parsed === null) return;
    save.mutate({ date: today, weight_kg: parsed, notes: existing?.notes ?? null }, { onSuccess: () => setKg("") });
  };
  return (
    <form onSubmit={submit} className="relative flex items-end gap-3.5">
      <label className="flex min-w-0 flex-1 items-baseline gap-2 border-b border-muted focus-within:border-accent focus-within:shadow-[0_1px_0_var(--color-accent)]">
        <input
          ref={field}
          aria-label="Today's weight (kg)"
          inputMode="decimal"
          autoComplete="off"
          value={kg}
          onChange={(e) => setKg(e.target.value)}
          placeholder={weighInHint(latest)}
          {...refusedBy("quick-weigh-in-why", why)}
          className={cn(
            "figure h-[70px] w-full text-[64px] leading-[70px] tracking-[-0.03em] outline-hidden",
            latest === null ? "placeholder:text-dim" : "placeholder:text-muted",
          )}
        />
        <span aria-hidden="true" className="text-muted">kg</span>
      </label>
      <Button type="submit" disabled={kg.trim() !== "" && parsed === null}>
        {existing ? "Update" : "Log"}
      </Button>
      {/* Out of the row, which stands on the line. */}
      <div className="absolute top-full mt-1">
        <Refused id="quick-weigh-in-why">{why}</Refused>
      </div>
    </form>
  );
}
