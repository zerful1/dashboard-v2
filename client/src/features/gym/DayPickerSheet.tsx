import type { SplitDay } from "@dashboard/shared";
import { Sheet } from "@/components/ui/Sheet";
import { cn } from "@/lib/cn";

/** The split's days, behind Gym's title, as a road: the current one is the filled stop. */
export function DayPickerSheet({
  open,
  days,
  selected,
  onPick,
  onClose,
}: {
  open: boolean;
  days: SplitDay[];
  selected: number;
  onPick: (dayType: number) => void;
  onClose: () => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title="Training day">
      {/* Sits at the foot of a phone's sheet, under the thumb. */}
      <div className="flex min-h-[calc(var(--seen,100dvh)-190px)] flex-col justify-end lg:min-h-0">
        {days.map(({ day_type, label }) => {
          const active = day_type === selected;
          return (
            <button
              key={day_type}
              type="button"
              aria-pressed={active}
              onClick={() => {
                onPick(day_type);
                onClose();
              }}
              className={cn(
                "group relative flex min-h-16 w-full items-center pl-[34px] text-left hover:text-text",
                active ? "text-text" : "text-muted",
              )}
            >
              <span aria-hidden="true" className="absolute top-[40px] left-[7px] h-[49px] w-[1.5px] bg-dim group-last:hidden" />
              <span
                aria-hidden="true"
                className={cn("absolute left-0 size-[15px] rounded-full border", active ? "border-accent bg-accent" : "border-muted bg-bg")}
              />
              <span className="place min-w-0 text-[1.75rem] [overflow-wrap:anywhere]">{label}</span>
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}
