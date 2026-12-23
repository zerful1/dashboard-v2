import { useEffect, useRef, useState } from "react";
import { ChevronDown, X } from "lucide-react";
import { addDay, removeDay, renameDay, setWeekSlot } from "@dashboard/shared";
import type { DayType, SplitConfig } from "@dashboard/shared";
import { Sheet } from "@/components/ui/Sheet";
import { SheetAction } from "@/components/ui/SheetAction";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useSplit } from "@/hooks/useSplit";
import { cn } from "@/lib/cn";

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function SplitEditorSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { split, saveSplit } = useSplit();
  const [draft, setDraft] = useState<SplitConfig>(split);

  /** Seed only on the closed-to-open edge: reseeding on `split` would let the save's own refetch overwrite typing. */
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open && !wasOpen.current) setDraft(split);
    wasOpen.current = open;
  }, [open, split]);

  const canSave = draft.days.length > 0 && draft.days.every((d) => d.label.trim().length > 0);

  return (
    <Sheet open={open} onClose={onClose} title="Edit split">
      <h3 className="place text-[19px]">Training days</h3>
      {draft.days.map((d) => (
        <div key={d.day_type} className="flex items-center gap-2">
          <Input
            aria-label={`Name for day ${d.day_type}`}
            value={d.label}
            onChange={(e) => setDraft((c) => renameDay(c, d.day_type, e.target.value))}
            placeholder="Day name"
          />
          <button
            type="button"
            onClick={() => setDraft((c) => removeDay(c, d.day_type))}
            disabled={draft.days.length <= 1}
            aria-label={`Remove ${d.label || "day"}`}
            className="grid size-11 shrink-0 place-items-center text-muted hover:text-text disabled:opacity-30"
          >
            <X size={16} />
          </button>
        </div>
      ))}
      <Button type="button" variant="ghost" className="mt-1" onClick={() => setDraft((c) => addDay(c))}>
        Add day
      </Button>

      <h3 className="place mt-[30px] mb-1 text-[19px]">Weekly rotation</h3>
      {WEEKDAYS.map((wd, i) => {
        const slot = draft.week[i] ?? "rest";
        const rest = slot === "rest";
        return (
          // A road of seven days: training days are filled stops, rest days hollow.
          <div key={wd} className="group relative flex min-h-[50px] items-center pl-8">
            <span aria-hidden="true" className="absolute top-1/2 left-[7px] h-full w-[1.5px] bg-dim group-last:hidden" />
            <span
              aria-hidden="true"
              data-rest={rest}
              className={cn("absolute left-0 size-[15px] rounded-full border", rest ? "border-muted bg-bg" : "border-accent bg-accent")}
            />
            <span aria-hidden="true" className="w-[118px] shrink-0 font-bold">{wd}</span>
            <div className="relative min-w-0 flex-1">
              <select
                aria-label={`${wd} training day`}
                value={String(slot)}
                onChange={(e) => {
                  const v = e.target.value;
                  const next: DayType = v === "rest" ? "rest" : Number(v);
                  setDraft((c) => setWeekSlot(c, i, next));
                }}
                className={cn(
                  "min-h-12 w-full appearance-none truncate bg-transparent pr-7 text-lg font-medium",
                  rest ? "text-muted" : "text-text",
                )}
              >
                <option value="rest">Rest</option>
                {draft.days.map((d) => (
                  <option key={d.day_type} value={d.day_type}>
                    {d.label || `Day ${d.day_type}`}
                  </option>
                ))}
              </select>
              <ChevronDown size={18} aria-hidden="true" className="pointer-events-none absolute top-1/2 right-0 -translate-y-1/2" />
            </div>
          </div>
        );
      })}

      {!canSave && <p role="alert" className="mt-3 text-sm text-negative">Every day needs a name</p>}

      <SheetAction>
        <Button
          disabled={!canSave}
          loading={saveSplit.isPending}
          onClick={() => {
            saveSplit.mutate({
              days: draft.days.map((d) => ({ ...d, label: d.label.trim() })),
              week: draft.week,
            });
            onClose();
          }}
        >
          Save
        </Button>
      </SheetAction>
    </Sheet>
  );
}
