import { mondayOf, shiftISO, type HomeWeek } from "@dashboard/shared";
import { weekdayInitial } from "@/lib/dates";
import { cn } from "@/lib/cn";

/** The week: the count carries it, the dots say which days. */
export function WeekLine({ week, today }: {
  /** `target` and `planned` are null when the split failed to load. */
  week: Omit<HomeWeek, "target"> & { target: number | null; planned: boolean[] | null };
  today: string;
}) {
  const monday = mondayOf(today);
  const sessions = `${week.logged === 1 && week.target === null ? "session" : "sessions"} this week`;
  return (
    <section aria-label="This week">
      <div className="flex items-end gap-3.5 lg:gap-5">
        <p className="figure text-[52px] whitespace-nowrap lg:text-[72px]">
          {week.logged}
          {week.target !== null && <span className="text-muted">/{week.target}</span>}
        </p>
        <ol aria-label={`${week.target === null ? week.logged : `${week.logged} of ${week.target}`} ${sessions}`} className="grid flex-1 grid-cols-7 lg:max-w-[250px]">
          {week.days.map((done, i) => {
            const date = shiftISO(monday, i);
            const planned = week.planned?.[i] ?? true;
            return (
              <li key={date} aria-hidden="true" className={cn("grid justify-items-center gap-1.5 text-[13px]", date !== today && "text-muted")}>
                <span
                  data-part="mark"
                  className={cn(
                    "grid h-3 w-3 place-items-center rounded-full border-[1.5px]",
                    done ? "border-accent bg-accent" : planned ? "border-muted bg-bg" : "border-transparent",
                  )}
                >
                  {/* A rest day is a short dash: nothing was missed. */}
                  {!done && !planned && <span className="w-[9px] border-t-[1.5px] border-dim" />}
                </span>
                {weekdayInitial(date)}
              </li>
            );
          })}
        </ol>
      </div>
      <p aria-hidden="true" className="mt-2 text-muted">
        {sessions}
      </p>
    </section>
  );
}
