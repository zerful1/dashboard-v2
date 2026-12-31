import { Fragment, useState } from "react";
import { setCell, type LiftDetail } from "@dashboard/shared";
import { Button } from "@/components/ui/Button";
import { Problem } from "@/components/ui/Problem";
import { Spinner } from "@/components/ui/Spinner";
import { LiftChart } from "@/features/weight/WeightChart";
import { useLiftDetail } from "@/hooks/useLiftStats";
import { useRetryFailed } from "@/hooks/useRetryFailed";
import { dayMonth } from "@/lib/dates";
import { cn } from "@/lib/cn";
import { WorksLine } from "../muscles/WorksLine";
import { BadgeText } from "./BadgeText";
import { liftBadge, TONE } from "./liftBadge";

const RECENT = 5;

/** One lift under its name: what it works, its best, its trend, and its recent sessions set by set. */
export function LiftDetailView({ name, today }: { name: string; today: string }) {
  const { detail, isPending, isError } = useLiftDetail(name, today);
  const retry = useRetryFailed();

  return (
    <div>
      {/* It needs only the name and the user's own choices, so it doesn't wait for the sets. */}
      <div className="pb-4 short:pb-1">
        <WorksLine exercise={name} />
      </div>
      {isPending ? (
        <Spinner label="Loading the lift" />
      ) : detail ? (
        <Trained detail={detail} today={today} />
      ) : isError ? (
        <Problem onRetry={retry}>Couldn&apos;t load this lift</Problem>
      ) : (
        <p className="text-muted">No sets for this lift yet</p>
      )}
    </div>
  );
}

function Trained({ detail, today }: { detail: LiftDetail; today: string }) {
  const [all, setAll] = useState(false);
  const { best, lastDate } = detail.progress;
  const badge = liftBadge(detail.progress);
  // "BW+12.5 × 5" and a set with both sides are too long for the full size.
  const long = best !== null && setCell(best).length > 9;

  return (
    <>
      <section aria-label="Best" className="flex flex-wrap items-end justify-between gap-x-4">
        <div className="min-w-0">
          <p className="lbl">Best</p>
          {best ? (
            <>
              <p className={cn("figure my-3 -ml-1 font-[250] whitespace-nowrap short:my-1.5", long ? "text-[52px] lg:text-[80px] short:text-[60px]" : "text-[76px] lg:text-[112px] short:text-[76px]")}>
                {setCell(best)}
              </p>
              <p>{dayMonth(best.date, today)}</p>
            </>
          ) : (
            <p className="mt-1">None in the last 32 weeks</p>
          )}
        </div>
        {badge ? (
          <p className={cn("tnum text-[1.625rem] whitespace-nowrap font-stretch-75% lg:text-4xl", TONE[badge.tone])}><BadgeText text={badge.text} /></p>
        ) : (
          <p className="tnum text-xl whitespace-nowrap text-muted font-stretch-75%">Last {dayMonth(lastDate, today)}</p>
        )}
      </section>
      {detail.allTime && (
        <p className="lbl tnum mt-2">
          All-time: {setCell(detail.allTime)}, {dayMonth(detail.allTime.date, today)}
        </p>
      )}

      {detail.chartAll && <p className="lbl mt-3.5">All history</p>}
      <div className="mt-3.5">
        <LiftChart points={detail.points} unit={!detail.bodyweightOnly ? "kg" : detail.addedWeight ? "added" : "reps"} today={today} allHistory={detail.chartAll} />
      </div>

      <section aria-label="Recent sessions" className="mt-6">
        <div className="flex items-baseline justify-between gap-3 pb-2">
          <h3 className="place text-[1.1875rem]">Recent sessions</h3>
          <span className="lbl tnum">{detail.sessions.length} in all</span>
        </div>
        {(all ? detail.sessions : detail.sessions.slice(0, RECENT)).map((s) => (
          <div key={s.session_id} className="grid grid-cols-[5.75rem_minmax(0,1fr)] gap-2.5 border-t border-raised py-2">
            <span className="tnum text-muted">{dayMonth(s.date, today)}</span>
            <span className="tnum flex flex-wrap gap-x-3.5">
              {s.sets.map((set, i) => (
                <Fragment key={i}>
                  <b className="font-medium whitespace-nowrap font-stretch-[88%]">{setCell(set)}</b>{" "}
                </Fragment>
              ))}
            </span>
          </div>
        ))}
        {!all && detail.sessions.length > RECENT && (
          <Button type="button" variant="subtle" onClick={() => setAll(true)} className="-ml-2.5">
            Show all
          </Button>
        )}
      </section>
    </>
  );
}
