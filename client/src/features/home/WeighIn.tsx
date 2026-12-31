import { useRef, type FormEvent } from "react";
import { shiftISO } from "@dashboard/shared";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Refused, refusedBy } from "@/components/ui/Refused";
import { prettyDate } from "@/lib/dates";
import { cn } from "@/lib/cn";
import { dropSecondTap } from "@/lib/doubleTap";
import { kg1 } from "@/lib/number";
import { parseWeighIn, weighInHint, weighInRefusal } from "@/features/weight/weighIn";
import type { useWeights } from "@/hooks/useWeights";

/** Home's top slot before today's weigh-in: one huge field, and the screen's one white action. */
export function WeighIn({ latest, latestDate, today, kg, onKg, save, wide }: {
  latest: number | null;
  latestDate: string | null;
  today: string;
  /** What has been typed; Home keeps it, so a failed save or a turned phone gives it back. */
  kg: string;
  onKg: (kg: string) => void;
  save: ReturnType<typeof useWeights>["saveWeight"];
  wide: boolean;
}) {
  const parsed = parseWeighIn(kg);
  const why = weighInRefusal(kg);
  const input = useRef<HTMLInputElement>(null);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    // Log with nothing typed goes to the field: the weight is all that's missing.
    if (!kg.trim()) input.current?.focus();
    if (parsed === null) return;
    // The day moves up at once, and puts Add food under the finger.
    dropSecondTap();
    save.mutate({ date: today, weight_kg: parsed });
  };
  // Joined, so a narrow phone doesn't leave the month on a line of its own.
  const when = latestDate === shiftISO(today, -1) ? "yesterday" : latestDate ? `on ${prettyDate(latestDate)}`.replaceAll(" ", "\u00a0") : "";
  const last = latest === null ? "No weigh-ins yet" : `${kg1(latest)} kg ${when}`;
  const field = (
    <>
      <Input
        ref={input}
        aria-label="Today's weight (kg)"
        inputMode="decimal"
        autoComplete="off"
        value={kg}
        onChange={(e) => onKg(e.target.value)}
        placeholder={weighInHint(latest)}
        data-glide="kg"
        className={cn(
          "figure block border-transparent font-[250] tracking-[-0.045em] -indent-[0.064em] text-[min(188px,48vw)] sideways:text-[30vh] h-[0.8em] leading-[0.8em] lg:h-[0.86em] lg:w-[2.05em] lg:text-[min(270px,35vh,19vw)] lg:leading-[0.86em] short:text-[min(33vh,19vw)] low:text-[min(28vh,19vw)]",
          // The last weigh-in is there to be read; the 0.0 of someone with none is only an empty box.
          latest !== null && "placeholder:text-muted",
        )}
        {...refusedBy("weigh-in-why", why)}
      />
      <Refused id="weigh-in-why">{why}</Refused>
    </>
  );
  const log = (
    <Button type="submit" disabled={kg.trim() !== "" && parsed === null} className="min-w-[116px] lg:min-w-[150px]">
      Log
    </Button>
  );

  if (wide) {
    return (
      <form onSubmit={submit}>
        <h2 className="place text-xl xl:text-[1.375rem]">Weigh-in</h2>
        <div className="mt-1.5 mb-4">{field}</div>
        <div className="flex items-center gap-[26px]">
          {log}
          <span className="text-muted">{last}</span>
        </div>
      </form>
    );
  }
  return (
    <form onSubmit={submit}>
      {field}
      <div className="mt-4 flex items-start justify-between">
        <p className="relative pl-[34px]">
          <svg width="26" height="26" aria-hidden="true" className="absolute -top-3.5 left-0 overflow-visible">
            <path d="M3 -2V12L14 27H26" fill="none" className="stroke-muted" />
          </svg>
          <b className="block font-bold">Weigh-in</b>
          <span className="text-muted">{last}</span>
        </p>
        {log}
      </div>
    </form>
  );
}
