import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { addDay, removeDay, renameDay, setWeekSlot, SPLIT_DAYS_MAX, SPLIT_LABEL_MAX } from "@dashboard/shared";
import type { DayType, SplitConfig } from "@dashboard/shared";
import { Sheet } from "@/components/ui/Sheet";
import { SheetAction } from "@/components/ui/SheetAction";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Refused, refusedBy } from "@/components/ui/Refused";
import { Select } from "@/components/ui/Select";
import { useSplit } from "@/hooks/useSplit";
import { announce } from "@/lib/announce";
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

  const labels = draft.days.map((d) => d.label.trim().toLowerCase());
  /** Why a day can't keep its name. Both of two alike are told, so it is said beside the one being typed. */
  const whyNot = (label: string) =>
    !label ? "Every day needs a name" : labels.filter((l) => l === label).length > 1 ? "Another day has this name" : undefined;
  const canSave = draft.days.length > 0 && !labels.some(whyNot);

  return (
    <Sheet open={open} onClose={onClose} title="Edit split">
      <h3 className="place text-[1.1875rem]">Training days</h3>
      {draft.days.map((d, i) => {
        const why = whyNot(labels[i]!);
        const whyId = `split-day-${d.day_type}-why`;
        return (
          <div key={d.day_type} data-row>
            <div className="flex items-center gap-2">
              <Input
                aria-label={`Name for day ${d.day_type}`}
                value={d.label}
                onChange={(e) => setDraft((c) => renameDay(c, d.day_type, e.target.value))}
                placeholder="Day name"
                maxLength={SPLIT_LABEL_MAX}
                {...refusedBy(whyId, why)}
              />
              <button
                type="button"
                onClick={() => {
                  setDraft((c) => removeDay(c, d.day_type));
                  announce(`${d.label || "Day"} removed`);
                }}
                disabled={draft.days.length <= 1}
                aria-label={`Remove ${d.label || "day"}`}
                className="grid size-11 shrink-0 place-items-center text-muted hover:text-text disabled:opacity-30"
              >
                <X size={16} />
              </button>
            </div>
            <Refused id={whyId}>{why}</Refused>
          </div>
        );
      })}
      <Button type="button" variant="ghost" className="mt-1" disabled={draft.days.length >= SPLIT_DAYS_MAX} onClick={() => setDraft((c) => addDay(c))}>
        Add day
      </Button>

      <h3 className="place mt-[30px] mb-1 text-[1.1875rem]">Weekly rotation</h3>
      {WEEKDAYS.map((wd, i) => {
        const slot = draft.week[i] ?? "rest";
        const rest = slot === "rest";
        return (
          // A road of seven days: training days are filled stops, rest days hollow.
          <div key={wd} className="group relative flex min-h-[50px] items-center pl-8 large-text:flex-wrap large-text:pt-3">
            <span aria-hidden="true" className="absolute top-1/2 left-[7px] h-full w-[1.5px] bg-dim group-last:hidden" />
            <span
              aria-hidden="true"
              data-rest={rest}
              className={cn("absolute left-0 size-[15px] rounded-full border", rest ? "border-muted bg-bg" : "border-accent bg-accent")}
            />
            <span aria-hidden="true" className="w-[118px] shrink-0 font-bold large-text:w-full">{wd}</span>
            <Select
              box="min-w-0 flex-1 large-text:basis-full"
              aria-label={`${wd} training day`}
              value={String(slot)}
              onChange={(e) => {
                const v = e.target.value;
                const next: DayType = v === "rest" ? "rest" : Number(v);
                setDraft((c) => setWeekSlot(c, i, next));
              }}
              className={cn(
                "truncate bg-transparent text-lg font-medium",
                rest && "text-muted",
              )}
            >
              <option value="rest">Rest</option>
              {draft.days.map((d) => (
                <option key={d.day_type} value={d.day_type}>
                  {d.label || `Day ${d.day_type}`}
                </option>
              ))}
            </Select>
          </div>
        );
      })}

      <SheetAction>
        <Button
          disabled={!canSave}
          loading={saveSplit.isPending}
          // Closes only once saved: a failed save keeps the edits.
          onClick={() =>
            saveSplit.mutate(
              { days: draft.days.map((d) => ({ ...d, label: d.label.trim() })), week: draft.week },
              { onSuccess: onClose },
            )
          }
        >
          Save
        </Button>
      </SheetAction>
    </Sheet>
  );
}
