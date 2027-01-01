import { useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { HomeTop } from "@dashboard/shared";
import { useToday } from "@/hooks/useToday";
import { useHomeDay } from "@/hooks/useHomeDay";
import { useHabits } from "@/hooks/useHabits";
import { useLastTimes } from "@/hooks/useLastTimes";
import { useGlide } from "@/hooks/useGlide";
import { useRetryFailed } from "@/hooks/useRetryFailed";
import { useViewport } from "@/hooks/useViewport";
import { isLow, isShort, isSideways } from "@/land/PlaceName";
import { useWide } from "@/hooks/useWide";
import { longDate } from "@/lib/dates";
import { kg1 } from "@/lib/number";
import { cn } from "@/lib/cn";
import { Band } from "@/components/ui/Band";
import { Problem } from "@/components/ui/Problem";
import { Spinner } from "@/components/ui/Spinner";
import { TodayHabitsCard } from "@/features/habits/TodayHabitsCard";
import { HomeRoad } from "@/features/home/HomeRoad";
import { Node } from "@/features/home/Node";
import { WeighIn } from "@/features/home/WeighIn";
import { WorkoutSection } from "@/features/home/WorkoutSection";
import { FoodSection } from "@/features/home/FoodSection";
import { WeightSection } from "@/features/home/WeightSection";
import { WeekLine } from "@/features/home/WeekLine";
import { AddFoodSheet } from "@/features/nutrition/AddFoodSheet";

const ORDER = ["weigh-in", "workout", "food"] as const satisfies readonly HomeTop[];
/** How far down each stop sits on a desktop's road, in px; the next thing gets the wide column. */
const DROP = { "weigh-in": 34, workout: 62, food: 44 } as const;
/** The same on a short window, where the habits under them would run off its end. */
const DROP_SHORT = { "weigh-in": 28, workout: 48, food: 36 } as const;
/** And on the lowest (`low` in styles.css). */
const DROP_LOW = { "weigh-in": 26, workout: 38, food: 27 } as const;
const COLUMNS: Record<HomeTop, string> = { "weigh-in": "1.72fr 1fr 1fr", workout: ".82fr 1.72fr 1fr", food: ".82fr 1fr 1.72fr" };

/** Today at a glance: the day is one road, and the next thing on it is huge and has the one white action. */
export function HomePage() {
  // Kept current: an app left open overnight rolls to the new day.
  const today = useToday();
  const home = useHomeDay(today);
  // Started here with the rest of the day, as the habits were the last thing to arrive; the list reads the same entry.
  useHabits();
  // Gym's first question, asked while the day is still being read: its road stands where last time's weights put it.
  useLastTimes(home.workout.list.map((e) => e.name), today);
  const retry = useRetryFailed();
  const wide = useWide();
  const view = useViewport();
  const [adding, setAdding] = useState(false);
  const openAdd = () => setAdding(true);
  // Typed for one day only: yesterday's half-typed weight must not be waiting this morning.
  const [draft, setDraft] = useState({ date: today, kg: "" });

  const { top, weight, workout, food, week } = home;
  const low = isLow(view);
  const drop = low ? DROP_LOW : isShort(view) ? DROP_SHORT : DROP;
  const day = useRef<HTMLDivElement>(null);
  useGlide(day, home.isPending ? "" : `${top} ${wide}`);

  const passed: Record<HomeTop, boolean> = {
    "weigh-in": !weight.isError && weight.summary.latestDate === today,
    workout: !workout.isError && !!workout.progress?.finished,
    food: !food.isError && food.day.kcal > 0,
  };
  const state = (k: HomeTop) => (k === top ? "here" : passed[k] ? "passed" : "ahead");

  const section = (k: HomeTop): ReactNode => {
    const prominent = k === top;
    if (k === "weigh-in") {
      if (!prominent) return <WeightSection weight={weight} wide={wide} onRetry={retry} />;
      return (
        <WeighIn
          latest={weight.summary.latest}
          latestDate={weight.summary.latestDate}
          today={today}
          kg={draft.date === today ? draft.kg : ""}
          onKg={(kg) => setDraft({ date: today, kg })}
          save={weight.saveWeight}
          wide={wide}
        />
      );
    }
    if (k === "workout") {
      const width = wide ? Math.min(view.w, 1680) * (prominent ? 0.4 : 0.24) : Math.min(view.w, 640) - (prominent ? 54 : 128);
      // On a desktop no taller than the window can spare, as the other two figures are.
      const most = prominent ? (wide ? Math.min(136, view.h * (low ? 0.128 : 0.144)) : isSideways(view) ? 56 : 88) : wide ? 44 : 31;
      return <WorkoutSection workout={workout} prominent={prominent} wide={wide} room={{ width, most }} today={today} onRetry={retry} />;
    }
    return <FoodSection food={food} prominent={prominent} wide={wide} onAdd={openAdd} onRetry={retry} />;
  };

  const weekLine = week.isError ? <Problem onRetry={retry}>Couldn&apos;t load your week</Problem> : <WeekLine week={week} today={today} />;

  return (
    <div>
      {wide ? (
        <>
          <h1 className="sr-only">Today</h1>
          <Band>
            <p className="place text-[1.75rem] leading-none tracking-[-0.02em] xl:text-4xl">{longDate(today, today)}</p>
          </Band>
        </>
      ) : (
        <header>
          <p className="font-medium">{longDate(today, today)}</p>
          <h1 className="place mt-[7px] text-[34px] leading-none">Today</h1>
        </header>
      )}

      {home.isPending ? (
        <div className="pt-10">
          <Spinner label="Loading your day" />
        </div>
      ) : wide ? (
        <div ref={day} data-top={top}>
          <div className="relative grid gap-x-[clamp(36px,4vw,72px)]" style={{ gridTemplateColumns: COLUMNS[top] }}>
            <HomeRoad wide />
            {ORDER.map((k) => (
              <section key={k} data-item={k} className="relative min-w-0" style={{ paddingTop: drop[k] }}>
                <Node state={state(k)} className="left-[7.5px]" style={{ top: drop[k] - 26 }} />
                {section(k)}
              </section>
            ))}
          </div>
          {/* On the same columns, so the week stands under the food. Clear of the weigh-in's white button, which ends lowest. */}
          <div className={cn("mt-[38px] grid items-center gap-x-[clamp(36px,4vw,72px)] snug:mt-5 short:mt-2.5", top === "weigh-in" ? "low:mt-3" : "low:mt-0")} style={{ gridTemplateColumns: COLUMNS[top] }}>
            <div className="col-span-2 min-w-0">
              <TodayHabitsCard wide />
            </div>
            <div className="min-w-0">{weekLine}</div>
          </div>
        </div>
      ) : (
        <div ref={day} data-top={top} className="relative flex max-w-[37.5rem] flex-col gap-9 pt-10">
          <HomeRoad wide={false} />
          {ORDER.filter((k) => k !== top && passed[k] && k !== "food").map((k, i) => (
            <Node key={k} state="passed" className="left-[calc(100%+1px)]" style={{ top: -36 + i * 26 }} />
          ))}
          {/* Beside its stop: the rest of the weight is below the habits, where a slip in typing it went unseen. In large text
              the date reaches across, so it stands beside "Today". */}
          {top !== "weigh-in" && passed["weigh-in"] && (
            <Link to="/weight" className="tnum absolute -top-[36px] right-3 flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-end font-medium large-text:-top-[14px]">
              {`${kg1(weight.summary.latest!)}\u00a0kg`}
            </Link>
          )}
          {/* Clear of the road, which runs down beside it. */}
          <div data-item={top} className="relative pr-3.5">
            {!(top === "food" && food.isError) && <Node state="here" className="-top-5 left-[calc(100%+1px)]" />}
            {section(top)}
          </div>
          {top !== "workout" && (workout.isError || workout.isRest || workout.progress) && (
            <Stop item="workout" failed={workout.isError} state={state("workout")} className="ml-[88px]" node="-left-[26.5px] top-5">
              {section("workout")}
            </Stop>
          )}
          {top !== "food" && (
            <Stop item="food" failed={food.isError} state={state("food")} className="pr-3.5" node="left-[calc(100%+1px)] top-8">
              {section("food")}
            </Stop>
          )}
          <TodayHabitsCard />
          {/* The weigh-in on top already says the last weight. */}
          {top !== "weigh-in" && (weight.isError || weight.summary.latest !== null) && (
            <Stop item="weight" failed={weight.isError} state={state("weigh-in")} className="ml-[88px]" node="-left-[26.5px] top-7">
              {section("weigh-in")}
            </Stop>
          )}
          <Stop item="week" failed={week.isError} state="joint" node="-top-4 left-[23.5px]">
            {weekLine}
          </Stop>
        </div>
      )}

      <AddFoodSheet open={adding} onClose={() => setAdding(false)} date={today} addEntry={food.addEntry} />
    </div>
  );
}

/** One stop on the phone's road; a failed one is marked by its own cross. */
function Stop({ item, state, failed = false, className, node, children }: {
  item: string;
  state: "here" | "passed" | "ahead" | "joint";
  failed?: boolean;
  className?: string;
  node: string;
  children: ReactNode;
}) {
  return (
    <div data-item={item} className={cn("relative", className)}>
      {!failed && <Node state={state} className={node} />}
      {children}
    </div>
  );
}
