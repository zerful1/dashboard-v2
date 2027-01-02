import { Link } from "react-router-dom";
import { setCell, type WorkoutProgress, type WorkoutSet } from "@dashboard/shared";
import { buttonClass } from "@/components/ui/Button";
import { Arrow } from "@/components/ui/Arrow";
import { DayName } from "@/components/ui/DayName";
import { Problem } from "@/components/ui/Problem";
import { topSet } from "@/features/gym/topSet";
import { useLastTimes } from "@/hooks/useLastTimes";
import { cn } from "@/lib/cn";
import { fitWord } from "@/lib/fitWord";
import { plural } from "@/lib/number";

export interface HomeWorkout {
  label: string;
  /** The day type Home is showing, which on a swapped day is not the scheduled one. Null on a rest day. */
  dayType: number | null;
  isRest: boolean;
  progress: WorkoutProgress | null;
  /** Today's exercises and any others logged, each with today's sets. */
  list: { name: string; sets: WorkoutSet[] }[];
  isError: boolean;
}


/** "5 exercises, not started", or "3 of 5 exercises, 9 sets". */
function detail(p: WorkoutProgress): string {
  // A cardio-only day is done.
  if (p.sets === 0 && p.cardio > 0) return "Cardio only";
  if (!p.started) return p.total > 0 ? `${plural(p.total, "exercise")}, not started` : "Not started";
  return `${p.done} of ${plural(p.total, "exercise")}, ${plural(p.sets, "set")}`;
}

/** Today's workout: huge with the white action in the top slot, smaller below it. A desktop lists the exercises too. */
export function WorkoutSection({ workout, prominent = false, wide = false, room, today, onRetry }: {
  workout: HomeWorkout;
  prominent?: boolean;
  wide?: boolean;
  /** The room for the day's name and the largest it may be, in px. */
  room: { width: number; most: number };
  today: string;
  onRetry?: () => void;
}) {
  if (workout.isError) return <Problem onRetry={onRetry}>Couldn&apos;t load your workout</Problem>;
  // A rest day is not a task: no button.
  if (workout.isRest) return <h2 className={cn("place", wide ? "text-[44px] tracking-[-0.03em]" : "text-[31px]")}>Rest day</h2>;
  const p = workout.progress;
  if (!p) return null;
  const verb = p.started ? "Continue" : "Start";
  // Open Gym on the day named here: on a swapped day the scheduled one would show nothing ticked.
  const toDay = workout.dayType === null ? undefined : { gymDay: workout.dayType };
  const name = (
    <h2
      data-glide="day"
      className={cn("place w-max max-w-full", prominent ? "-ml-[0.055em] font-black tracking-[-0.045em] leading-[0.88]" : "tracking-[-0.02em]")}
      style={{ fontSize: fitWord(workout.label, room.width, room.most) }}
    >
      <DayName name={workout.label} />
    </h2>
  );
  const start = (
    <Link to="/gym" state={toDay} className={buttonClass(prominent ? "primary" : "ghost")}>
      {verb} workout
      <Arrow />
    </Link>
  );
  const list = wide && workout.list.length > 0 && <Exercises list={workout.list} today={today} big={prominent} toDay={toDay} />;

  if (prominent) {
    return (
      <>
        {name}
        <div data-glide="workout" className="mt-4 flex flex-col items-start gap-[18px] lg:mt-10 lg:mb-5 lg:flex-row lg:items-center lg:gap-[26px] short:mt-4 short:mb-2 low:mb-1">
          <p className="text-lg lg:order-1 lg:text-base lg:text-muted">{detail(p)}</p>
          {start}
        </div>
        {list}
      </>
    );
  }
  return (
    <>
      {name}
      <div data-glide="workout">
        <p className="text-muted lg:mt-2 lg:mb-3 short:mb-1.5">{detail(p)}</p>
        {p.finished && <span className="sr-only">Done</span>}
        {list}
        {!p.finished && start}
      </div>
    </>
  );
}

/** Each exercise with what it was last time, or today's best set once it has one. */
function Exercises({ list, today, big, toDay }: { list: HomeWorkout["list"]; today: string; big: boolean; toDay?: { gymDay: number } }) {
  const { byName } = useLastTimes(list.map((e) => e.name), today);
  return (
    <ul className={cn("mb-2 text-base short:mb-0", big && "text-lg short:text-[1rem]")}>
      {list.map((e) => {
        const done = e.sets.length > 0;
        const top = topSet(done ? e.sets : (byName.get(e.name)?.sets ?? []));
        return (
          <li key={e.name}>
            <Link to="/gym" state={toDay} className="flex min-h-[34px] items-baseline gap-3 py-1.5 leading-tight pointer-coarse:min-h-11 pointer-coarse:py-3 short:pointer-fine:min-h-7 short:pointer-fine:py-[3px] low:pointer-fine:min-h-6 low:pointer-fine:py-px hover:underline hover:decoration-1 hover:underline-offset-4">
              <span
                aria-hidden="true"
                data-part="mark"
                className={cn("h-2 w-2 shrink-0 self-center rounded-full border-[1.5px]", done ? "border-accent bg-accent" : "border-muted")}
              />
              <span className="flex-1 font-medium">
                {e.name}
                {done && <span className="sr-only">, done</span>}
              </span>
              {top && <span className={cn("figure text-xl font-normal whitespace-nowrap", big && "text-2xl short:text-[1.25rem]", !done && "text-muted")}>{setCell(top)}</span>}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
