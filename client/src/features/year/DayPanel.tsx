import { Fragment, type Ref } from "react";
import { habitsOn, setCell, shiftISO, timeOffOn, type TimeOff, type WorkoutSet } from "@dashboard/shared";
import { Button } from "@/components/ui/Button";
import { DayName } from "@/components/ui/DayName";
import { NoFigure } from "@/components/ui/NoFigure";
import { Step } from "@/components/ui/Step";
import { topSet } from "@/features/gym/topSet";
import { useHabits } from "@/hooks/useHabits";
import { useSessionDetail } from "@/hooks/useSessionDetail";
import type { useYear } from "@/hooks/useYear";
import { cn } from "@/lib/cn";
import { monthLabel, rangeLabel, spokenDate } from "@/lib/dates";
import { kg1, n0, plural } from "@/lib/number";
import { TimeOffForm } from "./TimeOffForm";
import type { YearMap } from "./yearMap";

const LINK = "relative underline decoration-1 underline-offset-4 hover:decoration-2 after:absolute after:-inset-x-3.5 after:-inset-y-[15px]";

/** The best set of each lift, in the order they were done. */
function bestSets(sets: readonly WorkoutSet[]): WorkoutSet[] {
  return [...new Set(sets.map((s) => s.exercise_name))].map((name) => topSet(sets.filter((s) => s.exercise_name === name))!);
}

function BestSets({ sessionId }: { sessionId: string }) {
  const { data } = useSessionDetail(sessionId);
  if (!data?.sets.length) return null;
  return (
    <ul className="mb-7 short:mb-3">
      {bestSets(data.sets).map((s) => (
        <li key={s.exercise_name} className="flex items-center justify-between gap-4 border-t border-raised py-[9px] text-[0.9375rem] short:py-[5px] leading-tight font-semibold">
          <span>{s.exercise_name}</span>
          <span className="figure text-[1.4375rem] leading-none font-[450] whitespace-nowrap">{setCell(s)}</span>
        </li>
      ))}
    </ul>
  );
}

/** One day of the year: the weigh-in, the workout, the food and the habits, each a way to its page. */
export function DayPanel({ ref, date, today, map, year, wide, editing, onEdit, onDay, onOpen }: {
  ref: Ref<HTMLDivElement>;
  date: string;
  today: string;
  map: YearMap;
  year: Pick<ReturnType<typeof useYear>, "days" | "weights" | "timeOff">;
  wide: boolean;
  /** The time off form is open in the panel's place. */
  editing: boolean;
  onEdit: (editing: boolean) => void;
  onDay: (date: string) => void;
  onOpen: (to: string, state?: object) => void;
}) {
  const { habits } = useHabits();
  const off: TimeOff | undefined = timeOffOn(year.timeOff, date);
  const weighIn = year.weights.find((e) => e.date === date);
  // Two sessions can share a day: both are named, the longer first, over what they come to.
  const sessions = year.days.sessions.filter((s) => s.date === date).sort((a, b) => b.sets - a.sets);
  const sets = sessions.reduce((sum, s) => sum + s.sets, 0);
  const volume = Math.round(sessions.reduce((sum, s) => sum + s.volume_kg, 0));
  const kcal = year.days.food.find((f) => f.date === date)?.calories;
  const done = year.days.habits.find((h) => h.date === date)?.done ?? 0;
  const of = habitsOn(habits, date, done);
  const peak = map.peaks.find((p) => p.date === date);

  const panel = "relative border-t border-edge bg-bg px-5 pt-2.5 pb-1.5 sideways:col-start-2 sideways:row-start-2 sideways:overflow-y-auto sideways:border-0 lg:col-start-3 lg:row-span-2 lg:row-start-1 lg:-mx-1 lg:-mt-1 lg:overflow-x-hidden lg:overflow-y-auto lg:border-0 lg:p-1 lg:pb-[30px] lg:[scrollbar-width:none]";
  if (editing) {
    return (
      <div ref={ref} className={panel}>
        <TimeOffForm key={off?.id ?? date} date={date} off={off ?? null} wide={wide} onClose={() => onEdit(false)} />
      </div>
    );
  }

  const spoken = spokenDate(date);
  const heading = date === today ? "Today" : wide ? spoken.replace(/^(...)\w+/, "$1") : spoken;
  // Said with the date: going from day to day, only the heading is read out.
  const holds = [weighIn && `${kg1(weighIn.weight_kg)} kg`, ...sessions.map((s) => s.day_name), off && (off.reason ?? "Time off")].filter(Boolean).join(", ");
  // No taller than the figure it follows, or the map over it moves from a day with one to a day without.
  const unit = "ml-1 text-lg leading-0 font-[450] tracking-normal text-muted";
  return (
    <div ref={ref} className={panel}>
      <div className="flex items-center justify-between lg:gap-1.5">
        <h2 aria-live="polite" className="place min-w-0 text-[1.1875rem] tracking-[-0.02em] lg:text-[clamp(20px,1.5vw,27px)]">
          {heading}
          {holds && <span className="sr-only">, {holds}</span>}
        </h2>
        <div className="-mr-3.5 flex shrink-0 lg:mr-0">
          <Step label="Day before" back end={date <= map.first} onClick={() => onDay(shiftISO(date, -1))} className="text-text" />
          <Step label="Day after" end={date >= today} onClick={() => onDay(shiftISO(date, 1))} className="text-text" />
        </div>
      </div>

      <div className="mt-1 flex min-h-[66px] flex-wrap items-start gap-x-4 text-sm leading-[1.3] min-[380px]:gap-x-[22px] lg:block lg:text-base">
        <div className="lg:mb-[clamp(14px,3vh,30px)] short:mb-3">
          <p className="figure -ml-[3px] text-[50px] min-[380px]:text-[58px] lg:mt-4 lg:-ml-1.5 lg:text-[clamp(84px,min(11vw,17vh),170px)] short:mt-2 short:text-[72px]">
            {weighIn ? (
              <>
                {kg1(weighIn.weight_kg)}
                <small className={cn(unit, "lg:ml-2 lg:text-[30px]")}>kg</small>
              </>
            ) : (
              <NoFigure />
            )}
          </p>
          <p className="mt-[5px] text-muted lg:mt-3 lg:text-[1.0625rem]">
            {weighIn ? (
              <button type="button" className={LINK} onClick={() => onOpen("/weight", { weighIn })}>
                Weigh-in
              </button>
            ) : (
              "No weigh-in"
            )}
          </p>
        </div>

        <div className="min-w-0 flex-[1_1_4rem] lg:mb-3.5">
          {sessions.length > 0 ? (
            <>
              <h3 className="place mb-[5px] text-[1.1875rem] tracking-[-0.02em] [overflow-wrap:anywhere] lg:text-[1.6875rem]">
                {sessions.map((session, i) => (
                  <Fragment key={session.id}>
                    {i > 0 && (i === sessions.length - 1 ? " and " : ", ")}
                    <button type="button" className={cn(LINK, "text-left")} onClick={() => onOpen("/gym", date === today ? undefined : { session })}>
                      <DayName name={session.day_name} />
                    </button>
                  </Fragment>
                ))}
              </h3>
              <p className="tnum text-muted">{sets === 0 ? "Cardio" : `${plural(sets, "set")}${volume > 0 ? `, ${n0(volume)} kg` : ""}`}</p>
            </>
          ) : (
            <>
              <h3 className="mb-[5px] text-[1.0625rem] leading-tight font-semibold font-stretch-expanded text-muted lg:text-xl">
                {off ? (off.reason ?? "Time off") : date === today ? "Not trained yet" : "No workout"}
              </h3>
              {off && <p className="text-muted">{off.start_date === off.end_date ? "Day off" : rangeLabel(off.start_date, off.end_date, today)}</p>}
            </>
          )}
        </div>

        {wide && sessions.map((s) => s.sets > 0 && <BestSets key={s.id} sessionId={s.id} />)}

        <div className="ml-auto text-right lg:mt-[22px] lg:mb-3.5 lg:flex short:mt-3 short:mb-1.5 lg:items-baseline lg:gap-[9px] lg:text-left">
          <p className="figure text-[33px] leading-[.9] font-[350] lg:text-[46px]">
            {kcal === undefined ? (
              <NoFigure />
            ) : (
              <>
                {n0(kcal)}
                <small className={cn(unit, "text-base leading-0 lg:text-[1.375rem]")}>kcal</small>
              </>
            )}
          </p>
          <p className="mt-[5px] text-muted lg:mt-0">
            {kcal === undefined ? (
              "No food"
            ) : (
              <button type="button" className={LINK} onClick={() => onOpen("/nutrition", { day: date })}>
                Food
              </button>
            )}
          </p>
        </div>
      </div>

      <div className="flex min-h-11 items-center justify-between gap-3.5 text-sm lg:flex-wrap lg:text-[0.9375rem]">
        {peak ? (
          <p className="flex min-w-0 flex-1 items-baseline gap-[9px] leading-tight">
            <svg width="13" height="11" viewBox="0 0 13 11" fill="currentColor" aria-hidden="true" className="shrink-0">
              <path d="M6.5 0L13 11H0z" />
            </svg>
            <span>
              <b className="font-bold">{`${peak.exercise_name} ${peak.weightKg}\u00a0×\u00a0${peak.reps}`}</b>{" "}
              <span className="text-muted">{peak.biggest ? `${monthLabel(date, today)}'s biggest record` : "a new record"}</span>
            </span>
          </p>
        ) : (
          <p className="tnum min-w-0 flex-1 text-muted">{of > 0 && `${done} of ${plural(of, "habit")}`}</p>
        )}
        <Button variant="ghost" className="shrink-0 text-muted decoration-dim hover:text-text" onClick={() => onEdit(true)}>
          {off ? "Edit time off" : "Add time off"}
        </Button>
      </div>
    </div>
  );
}
