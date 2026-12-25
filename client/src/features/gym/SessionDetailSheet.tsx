import type { CSSProperties } from "react";
import { bodyweightLabel, cardioFacts, setCell, type WorkoutSession, type WorkoutSet } from "@dashboard/shared";
import { listDate } from "@/lib/dates";
import { useToday } from "@/hooks/useToday";
import { useSessionDetail } from "@/hooks/useSessionDetail";
import { Arrow } from "@/components/ui/Arrow";
import { Button } from "@/components/ui/Button";
import { Problem } from "@/components/ui/Problem";
import { Sheet } from "@/components/ui/Sheet";
import { SheetAction } from "@/components/ui/SheetAction";

/** About how wide SetFigure draws a set, in ems of its cell: the narrow figures average 0.42 a character, and two sides stand on two smaller lines. */
function widthOf(set: WorkoutSet): number {
  if (set.reps_left == null || set.reps_right == null) return 0.42 * setCell(set).length;
  const weight = set.is_bodyweight ? bodyweightLabel(set.weight_kg) : String(set.weight_kg);
  return 0.42 * 0.75 * Math.max(weight.length, `L${set.reps_left} R${set.reps_right}`.length);
}

/** A set; with both sides, the reps go on a second line so that it stays narrow. */
function SetFigure({ set }: { set: WorkoutSet }) {
  if (set.reps_left == null || set.reps_right == null) return setCell(set);
  return (
    <span className="block text-[0.75em] leading-tight">
      {set.is_bodyweight ? bodyweightLabel(set.weight_kg) : set.weight_kg}
      <span className="sr-only"> ×</span>
      <span className="block">
        L{set.reps_left} R{set.reps_right}
      </span>
    </span>
  );
}

/** One session set by set, and the way back into Log. Inside a sheet the action goes to its bottom bar. */
export function SessionDetail({ session, onEditInLog }: { session: WorkoutSession; onEditInLog: (s: WorkoutSession) => void }) {
  const { data, isPending, isError, refetch } = useSessionDetail(session.id);
  const sets = data?.sets ?? [];
  const cardio = data?.cardio ?? [];

  const names = [...new Set(sets.map((s) => s.exercise_name))];

  return (
    <>
      {isError && !data ? (
        <Problem onRetry={() => void refetch()}>Couldn&apos;t load this session</Problem>
      ) : (
        isPending && <p className="py-4 text-muted">Loading…</p>
      )}
      {data && names.length === 0 && cardio.length === 0 && <p className="py-4 text-muted">No data for this session</p>}

      {names.length > 0 && (
        // Each lift over its sets, as many across as there is room for: three on a phone. In a table the names were squeezed until they broke inside words.
        <ul className="@container">
          {names.map((name) => {
            const mine = sets.filter((x) => x.exercise_name === name);
            const last = Math.max(...mine.map((x) => x.set_number));
            return (
              <li key={name} style={{ "--em": Math.max(...mine.map(widthOf)).toFixed(2) } as CSSProperties} className="border-t border-raised py-2.5">
                <p className="font-bold [overflow-wrap:anywhere]">{name}</p>
                <ol className="mt-1.5 grid grid-cols-[repeat(auto-fill,minmax(min(104px,30%),1fr))] items-center gap-x-1 gap-y-1.5">
                  {Array.from({ length: last }, (_, i) => {
                    // By its number: with set 2 deleted, set 3 stays third.
                    const set = mine.find((x) => x.set_number === i + 1);
                    return (
                      // nowrap: "100 × 8" must not break. A long one is drawn smaller, so that they stand apart.
                      <li
                        key={i}
                        className="tnum text-[length:min(clamp(22px,7.4vw,30px),calc((100cqw-48px)/var(--em)/3))] whitespace-nowrap font-stretch-75% @min-[428px]:text-[length:min(24px,calc(92px/var(--em)))]"
                      >
                        {set ? <SetFigure set={set} /> : <span className="text-muted">—</span>}
                      </li>
                    );
                  })}
                </ol>
              </li>
            );
          })}
        </ul>
      )}

      {cardio.map((e) => (
        <p key={e.id} className="mt-4">
          <b>{e.exercise}</b> <span className="text-muted">{cardioFacts(e)}</span>
        </p>
      ))}

      <SheetAction>
        <div className="flex flex-1 justify-center lg:mt-5 lg:justify-start">
          <Button type="button" variant="ghost" onClick={() => onEditInLog(session)}>
            Edit in Log
            <Arrow />
          </Button>
        </div>
      </SheetAction>
    </>
  );
}

/** A phone's way into a session. */
export function SessionDetailSheet({
  session,
  onClose,
  onEditInLog,
}: {
  session: WorkoutSession | null;
  onClose: () => void;
  onEditInLog: (s: WorkoutSession) => void;
}) {
  const today = useToday();
  return (
    <Sheet open={!!session} onClose={onClose} title={session?.day_name ?? ""}>
      {session && (
        <>
          <p className="lbl -mt-2 pb-3">{listDate(session.date, today)}</p>
          <SessionDetail
            key={session.id}
            session={session}
            onEditInLog={(s) => {
              onClose();
              onEditInLog(s);
            }}
          />
        </>
      )}
    </Sheet>
  );
}
