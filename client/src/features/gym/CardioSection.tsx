import { useState } from "react";
import { cardioFacts, type CardioEntry } from "@dashboard/shared";
import { Arrow } from "@/components/ui/Arrow";
import { Button } from "@/components/ui/Button";
import { useCardio } from "@/hooks/useCardio";
import { useOneTap } from "@/hooks/useOneTap";
import { cn } from "@/lib/cn";
import { FOCUS } from "@/lib/focus";
import { CardioSheet } from "./CardioSheet";

/** The last stops on the day's road: what was done, then adding more. */
export function CardioSection({ dayType, date, here = false }: {
  dayType: number;
  date: string;
  /** Every exercise is done, so this is the next stop. */
  here?: boolean;
}) {
  const { entries, addCardio, updateCardio, deleteCardio } = useCardio(dayType, date);
  const [adding, setAdding] = useState(false);
  // Counted, so each opening starts from what is saved.
  const [edit, setEdit] = useState<{ n: number; entry: CardioEntry; open: boolean } | null>(null);

  // One for the list: the second half of a double tap lands on the next entry, moved up under the finger.
  const oneTap = useOneTap();

  return (
    <>
      {entries.map((e) => (
        <div key={e.id} data-row className="relative flex min-h-[64px] items-center gap-2 pl-[max(2.75rem,var(--after,0px))]">
          <svg data-node="passed" aria-hidden="true" width="15" height="15" className="absolute top-1/2 left-[10.5px] -translate-y-1/2 text-accent">
            <circle cx="7.5" cy="7.5" r="7.5" fill="currentColor" />
          </svg>
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => setEdit((was) => ({ n: (was?.n ?? 0) + 1, entry: e, open: true }))}
            className={cn("group relative min-h-[60px] min-w-0 flex-1 py-[9px] text-left [overflow-wrap:anywhere]", FOCUS)}
          >
            <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 -inset-x-2 lg:group-hover:bg-accent/5" />
            <span className="relative block lg:halo lg:group-hover:halo-tint-5">
              <span className="block font-bold">{e.exercise} </span>
              <span className="text-muted tnum">{cardioFacts(e)}</span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => oneTap() && deleteCardio.mutate(e.id)}
            aria-label={`Delete ${e.exercise}`}
            className="flex h-11 w-11 shrink-0 items-center justify-end pr-1 text-muted hover:text-negative"
          >
            <svg width="10" height="10" viewBox="0 0 10 10" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
              <path d="M1 1l8 8M9 1L1 9" />
            </svg>
          </button>
        </div>
      ))}

      <div className={cn("relative flex min-h-[64px] items-center", entries.length > 0 ? "pl-[max(2.75rem,var(--after,0px))]" : "pl-11")}>
        <i
          data-node={here ? "here" : "ahead"}
          aria-hidden="true"
          className="absolute top-1/2 left-[18px] h-[15px] w-[15px] -translate-1/2 rounded-full border-[1.5px] border-dim bg-bg"
        />
        <Button variant="ghost" aria-haspopup="dialog" onClick={() => setAdding(true)}>
          {entries.length > 0 ? "Add another" : "Add cardio"}
          <Arrow />
        </Button>
      </div>

      <CardioSheet
        open={adding}
        onClose={() => setAdding(false)}
        saving={addCardio.isPending}
        onSave={(fields, onSaved) => addCardio.mutate(fields, { onSuccess: onSaved })}
      />
      {edit && (
        <CardioSheet
          key={edit.n}
          entry={edit.entry}
          open={edit.open}
          onClose={() => setEdit({ ...edit, open: false })}
          saving={updateCardio.isPending}
          onSave={(fields, onSaved) => updateCardio.mutate({ id: edit.entry.id, fields }, { onSuccess: onSaved })}
        />
      )}
    </>
  );
}
