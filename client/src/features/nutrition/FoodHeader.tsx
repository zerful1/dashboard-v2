import { Button } from "@/components/ui/Button";
import { DateEyebrow } from "@/components/ui/DateEyebrow";
import { listDate, shortDate } from "@/lib/dates";
import { cn } from "@/lib/cn";

const QUIET = "text-muted decoration-dim hover:text-text";

/** The open day as Food's heading (it is the date control), with Targets and Copy day beside it. */
export function FoodHeader({
  date,
  today,
  wide,
  onDate,
  onTargets,
  onCopy,
}: {
  date: string;
  /** The page's today, so the heading and the page agree on it. */
  today: string;
  wide: boolean;
  onDate: (d: string) => void;
  onTargets: () => void;
  /** Missing until the day has loaded. */
  onCopy?: () => void;
}) {
  return (
    <div className={cn("flex items-center gap-x-5", wide ? "gap-x-8" : "flex-wrap justify-between")}>
      <DateEyebrow
        date={date}
        today={today}
        onDate={onDate}
        hang={!wide}
        // A phone's past day is as large as the widest date ("Wed 30 Sept") can be and still leave the two buttons their row.
        className={cn(
          "place font-extrabold leading-none",
          wide ? "text-[1.75rem] xl:text-4xl" : date === today ? "text-[34px]" : "text-[clamp(20px,calc((100vw-225px)/6.93),28px)]",
        )}
      >
        {date === today ? "Today" : (wide ? listDate : shortDate)(date, today)}
      </DateEyebrow>
      <div className="ml-auto flex gap-x-5">
        <Button variant="ghost" className={QUIET} onClick={onTargets}>
          Targets
        </Button>
        {onCopy && (
          <Button variant="ghost" className={QUIET} onClick={onCopy}>
            Copy day
          </Button>
        )}
      </div>
    </div>
  );
}
