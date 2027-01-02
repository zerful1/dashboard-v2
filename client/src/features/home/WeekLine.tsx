import { mondayOf, shiftISO, weekdayInitial, type HomeWeek } from "@dashboard/shared";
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
        <p aria-hidden="true" className="figure text-[52px] whitespace-nowrap lg:text-[72px] low:text-[52px]">
          {week.logged}
          {week.target !== null && <span className="text-muted">/{week.target}</span>}
        </p>
        {/* Said as one picture: a list with nothing to read in it may be passed over. */}
        <div role="img" aria-label={`${week.target === null ? week.logged : `${week.logged} of ${week.target}`} ${sessions}`} className="grid flex-1 grid-cols-7 lg:max-w-[250px]">
          {week.days.map((done, i) => {
            const date = shiftISO(monday, i);
            const planned = week.planned?.[i] ?? true;
            return (
              <div key={date} className={cn("grid justify-items-center gap-1.5 text-[0.8125rem]", date !== today && "text-muted")}>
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
              </div>
            );
          })}
        </div>
      </div>
      <p aria-hidden="true" className="mt-2 text-muted low:mt-1">
        {sessions}
      </p>
    </section>
  );
}
