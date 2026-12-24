import { useState } from "react";
import { cardioFacts } from "@dashboard/shared";
import { Arrow } from "@/components/ui/Arrow";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Sheet } from "@/components/ui/Sheet";
import { SheetAction } from "@/components/ui/SheetAction";
import { useCardio } from "@/hooks/useCardio";
import { parseDecimal } from "@/lib/number";

const FIELDS = [
  { key: "distance_miles", label: "Distance", unit: "mi" },
  { key: "duration_minutes", label: "Duration", unit: "min" },
  { key: "speed", label: "Speed", unit: "mph" },
  { key: "incline", label: "Incline", unit: "%" },
  { key: "calories_burned", label: "Calories", unit: "kcal" },
] as const;

const NAMES: Record<(typeof FIELDS)[number]["key"], string> = {
  distance_miles: "Distance (mi)",
  duration_minutes: "Duration (min)",
  speed: "Speed",
  incline: "Incline",
  calories_burned: "Calories",
};

/** The last stops on the day's road: what was done, then adding more. */
export function CardioSection({
  sessionId,
  date,
  dayType,
  here = false,
}: {
  sessionId: string | null;
  date: string;
  dayType: number;
  /** Every exercise is done, so this is the next stop. */
  here?: boolean;
}) {
  const { entries, addCardio, deleteCardio } = useCardio(sessionId, date, dayType);
  const [open, setOpen] = useState(false);
  // Held here, so closing the sheet keeps what was typed.
  const [exercise, setExercise] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});

  const num = (k: string) => parseDecimal(values[k] ?? "");
  // Minutes and calories are kept whole.
  const whole = (k: string) => {
    const v = num(k);
    return v === null ? null : Math.round(v);
  };
  // A filled box that isn't a number would otherwise be dropped without a word.
  const valid = !!exercise.trim() && FIELDS.every(({ key }) => !values[key]?.trim() || num(key) !== null);

  const submit = () => {
    if (!valid) return;
    addCardio.mutate(
      {
        exercise: exercise.trim(),
        distance_miles: num("distance_miles"),
        duration_minutes: whole("duration_minutes"),
        speed: num("speed"),
        incline: num("incline"),
        calories_burned: whole("calories_burned"),
      },
      // Only once saved: a failure leaves the sheet as it was, to try again.
      {
        onSuccess: () => {
          setExercise("");
          setValues({});
          setOpen(false);
        },
      },
    );
  };

  return (
    <>
      {entries.map((e) => (
        <div key={e.id} className="relative flex min-h-[64px] items-center gap-2 pl-11">
          <svg data-node="passed" aria-hidden="true" width="15" height="15" className="absolute top-1/2 left-[10.5px] -translate-y-1/2 text-accent">
            <circle cx="7.5" cy="7.5" r="7.5" fill="currentColor" />
          </svg>
          <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
            <span className="block font-bold">{e.exercise}</span>
            <span className="text-muted tnum">{cardioFacts(e)}</span>
          </span>
          <button
            type="button"
            onClick={() => deleteCardio.mutate(e.id)}
            aria-label={`Delete ${e.exercise}`}
            className="flex h-11 w-11 shrink-0 items-center justify-end pr-1 text-muted hover:text-negative"
          >
            <svg width="10" height="10" viewBox="0 0 10 10" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
              <path d="M1 1l8 8M9 1L1 9" />
            </svg>
          </button>
        </div>
      ))}

      <div className="relative flex min-h-[64px] items-center pl-11">
        <i
          data-node={here ? "here" : "ahead"}
          aria-hidden="true"
          className="absolute top-1/2 left-[18px] h-[15px] w-[15px] -translate-1/2 rounded-full border-[1.5px] border-dim bg-bg"
        />
        <Button variant="ghost" aria-haspopup="dialog" onClick={() => setOpen(true)}>
          {entries.length > 0 ? "Add another" : "Add cardio"}
          <Arrow />
        </Button>
      </div>

      <Sheet open={open} onClose={() => setOpen(false)} title="Cardio">
        <label htmlFor="cardio-exercise" className="lbl block">
          Exercise
        </label>
        <Input
          id="cardio-exercise"
          placeholder="e.g. Treadmill"
          value={exercise}
          onChange={(e) => setExercise(e.target.value)}
          aria-label="Cardio exercise"
        />
        <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4">
          {FIELDS.map(({ key, label, unit }) => (
            <div key={key}>
              <label htmlFor={`cardio-${key}`} className="lbl block">
                {label}
              </label>
              <div className="relative">
                <Input
                  id={`cardio-${key}`}
                  type="text"
                  inputMode="decimal"
                  aria-label={NAMES[key]}
                  className="pr-12"
                  value={values[key] ?? ""}
                  onChange={(e) => setValues((v) => ({ ...v, [key]: e.target.value }))}
                />
                <span aria-hidden="true" className="pointer-events-none absolute right-0 bottom-3 text-muted">
                  {unit}
                </span>
              </div>
            </div>
          ))}
        </div>
        {/* POST /api/cardio creates the session itself, so no "log a set first" guard. */}
        <SheetAction>
          <Button className="w-full" onClick={submit} disabled={!valid} loading={addCardio.isPending}>
            Log cardio
          </Button>
        </SheetAction>
      </Sheet>
    </>
  );
}
