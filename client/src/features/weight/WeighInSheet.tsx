import { useEffect, useId, useState, type FormEvent } from "react";
import { WEIGH_IN_NOTE_MAX, type BodyWeightEntry } from "@dashboard/shared";
import { Sheet } from "@/components/ui/Sheet";
import { SheetAction } from "@/components/ui/SheetAction";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Field } from "@/components/ui/Field";
import { DateSelector } from "@/components/ui/DateSelector";
import { listDate } from "@/lib/dates";
import type { useWeights } from "@/hooks/useWeights";
import { parseWeighIn, weighInHint, weighInRefusal } from "./weighIn";

export type WeighInTarget = { mode: "log" } | { mode: "edit"; entry: BodyWeightEntry };

interface Props {
  target: WeighInTarget | null;
  onClose: () => void;
  entries: BodyWeightEntry[];
  /** The page's today (CLAUDE.md, one clock per page). */
  today: string;
  save: ReturnType<typeof useWeights>["saveWeight"];
  remove: ReturnType<typeof useWeights>["deleteWeight"];
}

/** Logging and editing a weigh-in: Log opens on today with the date free, a weigh-in with it fixed. */
export function WeighInSheet(props: Props) {
  const { target, onClose, today } = props;
  const title = target === null ? "" : target.mode === "log" ? "Log weight" : `Edit ${listDate(target.entry.date, today)}`;
  return (
    <Sheet open={target !== null} onClose={onClose} title={title}>
      {/* A fresh form per opening: Log always starts on today, never the date picked last time. */}
      {target && <WeighInForm key={target.mode === "log" ? "log" : target.entry.id} {...props} target={target} />}
    </Sheet>
  );
}

function WeighInForm({ target, onClose, entries, today, save, remove }: Props & { target: WeighInTarget }) {
  const [date, setDate] = useState(target.mode === "edit" ? target.entry.date : today);
  const existing = entries.find((e) => e.date === date) ?? (target.mode === "edit" ? target.entry : null);
  // A failed save gives back what was typed, on its date: Log closed the sheet, so its form is gone.
  const failed = save.isError && save.variables?.date === date ? save.variables : null;
  const fields = failed
    ? { kg: String(failed.weight_kg), notes: failed.notes ?? "" }
    : { kg: existing?.weight_kg.toString() ?? "", notes: existing?.notes ?? "" };
  const [kg, setKg] = useState(fields.kg);
  const [notes, setNotes] = useState(fields.notes);
  // The latest weigh-in by date is the likeliest next one.
  const latest = entries.reduce<BodyWeightEntry | null>((a, e) => (a === null || e.date > a.date ? e : a), null);

  /** Reload the fields when the DATE changes, and only then, so a refetch can't overwrite what is typed. */
  useEffect(() => {
    setKg(fields.kg);
    setNotes(fields.notes);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date]);

  const form = useId();
  const parsed = parseWeighIn(kg);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (parsed === null) return;
    // The date is the upsert key: an edit never moves a weigh-in to another day.
    save.mutate({ date, weight_kg: parsed, notes: notes || null });
    onClose();
  };

  return (
    <form id={form} onSubmit={submit} className="space-y-4">
      {target.mode === "log" && (
        <div>
          <span className="lbl">Date</span>
          <DateSelector value={date} onChange={setDate} today={today} />
        </div>
      )}
      <Field label="Weight (kg)" htmlFor="weigh-in-kg" error={weighInRefusal(kg)}>
        <Input
          className="figure h-[104px] text-[112px] leading-[104px] font-[250] tracking-[-0.045em]"
          id="weigh-in-kg"
          // Text, as on Home: a number field hands over "" for "80,4", so the comma could never be read.
          inputMode="decimal"
          placeholder={weighInHint(latest?.weight_kg)}
          value={kg}
          onChange={(e) => setKg(e.target.value)}
        />
      </Field>
      <Field label="Notes" htmlFor="weigh-in-notes">
        <Input id="weigh-in-notes" maxLength={WEIGH_IN_NOTE_MAX} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      {existing && (
        <Button
          type="button"
          variant="ghost"
          className="text-negative decoration-negative"
          loading={remove.isPending}
          // A weigh-in still saving has an id the server never issued.
          disabled={existing.id.startsWith("optimistic-")}
          onClick={() => {
            remove.mutate(existing.id);
            onClose();
          }}
        >
          Delete
        </Button>
      )}
      <SheetAction>
        <Button type="submit" form={form} disabled={parsed === null} loading={save.isPending}>
          {target.mode === "edit" ? "Save" : existing ? "Update" : "Log"}
        </Button>
      </SheetAction>
    </form>
  );
}
