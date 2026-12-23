import { bodyweightLabel, cardioLine, setCell, type WorkoutSession, type WorkoutSet } from "@dashboard/shared";
import { listDate } from "@/lib/dates";
import { useToday } from "@/hooks/useToday";
import { useSessionDetail } from "@/hooks/useSessionDetail";
import { Arrow } from "@/components/ui/Arrow";
import { Button } from "@/components/ui/Button";
import { Problem } from "@/components/ui/Problem";
import { Sheet } from "@/components/ui/Sheet";
import { SheetAction } from "@/components/ui/SheetAction";

/** A set in the table; with both sides, the reps go on a second line so the column stays narrow. */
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
  // Derived, not hardcoded: sessions reach 22 sets, so a fixed column count would truncate history.
  const maxSet = sets.reduce((m, s) => Math.max(m, s.set_number), 0);
  const columns = Array.from({ length: maxSet }, (_, i) => i + 1);

  return (
    <>
      {isError && !data ? (
        <Problem onRetry={() => void refetch()}>Couldn&apos;t load this session</Problem>
      ) : (
        isPending && <p className="py-4 text-muted">Loading…</p>
      )}
      {data && names.length === 0 && cardio.length === 0 && <p className="py-4 text-muted">No data for this session</p>}

      {names.length > 0 && (
        // A phone stacks each exercise over its sets, three across; a desktop has room for the table.
        <div className="lg:overflow-x-auto">
          <table className="block w-full text-left lg:table lg:border-collapse">
            <thead className="sr-only lg:not-sr-only lg:table-header-group">
              <tr>
                <th className="lbl py-1.5 pr-3 font-normal">Exercise</th>
                {columns.map((n) => (
                  <th key={n} className="lbl px-2 py-1.5 font-normal">
                    {n}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="block lg:table-row-group">
              {names.map((name) => (
                <tr key={name} className="grid grid-cols-3 items-center gap-x-1 gap-y-1.5 border-t border-raised py-2.5 lg:table-row">
                  <td className="col-span-3 font-bold [overflow-wrap:anywhere] lg:py-3.5 lg:pr-3">{name}</td>
                  {columns.map((n) => {
                    const s = sets.find((x) => x.exercise_name === name && x.set_number === n);
                    return (
                      // nowrap: "100 × 8" must not break in a narrow column.
                      <td key={n} className="tnum text-[clamp(22px,7.4vw,30px)] whitespace-nowrap font-stretch-75% lg:px-2 lg:text-[22px]">
                        {s ? <SetFigure set={s} /> : <span className="text-muted">—</span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {cardio.map((e) => {
        const [exercise, ...facts] = cardioLine(e).split(" · ");
        return (
          <p key={e.id} className="mt-4">
            <b>{exercise}</b> <span className="text-muted">{facts.join(", ")}</span>
          </p>
        );
      })}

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
