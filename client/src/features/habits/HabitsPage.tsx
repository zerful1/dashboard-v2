import { useState } from "react";
import { lastSevenDays, MAX_HABITS, monthGrid, weekdayInitial } from "@dashboard/shared";
import { isUnsaved, useHabits } from "@/hooks/useHabits";
import { useTimeOff } from "@/hooks/useTimeOff";
import { useViewport } from "@/hooks/useViewport";
import { useWide } from "@/hooks/useWide";
import { Band } from "@/components/ui/Band";
import { Button } from "@/components/ui/Button";
import { Problem } from "@/components/ui/Problem";
import { Spinner } from "@/components/ui/Spinner";
import { cn } from "@/lib/cn";
import { monthLabel } from "@/lib/dates";
import { DESK, HabitRow, MonthHabitRow } from "./HabitRow";
import { EditHabitRow } from "./EditHabitRow";
import { AddHabitForm } from "./AddHabitForm";
import { HabitMonthSheet } from "./HabitMonthSheet";

/** Narrower than this, a month of days is too tight to press. */
const MONTH_FROM = 1280;

/** The Habits tab: each habit's streak and last 7 days (the whole month where there is room), its month, and editing. */
export function HabitsPage() {
  const { habits, today, isPending, isError, hasData, refetch, setDone, add, update, remove, reorder } = useHabits();
  // The weekly targets are lowered by it, so the rows wait for it.
  const { timeOff, isPending: offPending } = useTimeOff();
  const wide = useWide();
  const { w } = useViewport();
  const long = wide && w >= MONTH_FROM;
  const [editing, setEditing] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const week = lastSevenDays(today);
  // The first days of a month keep the last seven, so yesterday is always there to tick.
  const days = long ? [...week.filter((d) => d < `${today.slice(0, 7)}-01`), ...monthGrid(today.slice(0, 7)).days] : week;
  const Row = long ? MonthHabitRow : HabitRow;
  const waiting = isPending || offPending;
  const loaded = !waiting && !(isError && !hasData);
  const doneToday = habits.filter((h) => h.recent.includes(today)).length;

  function move(i: number, by: -1 | 1) {
    const ids = habits.map((h) => h.id);
    [ids[i], ids[i + by]] = [ids[i + by]!, ids[i]!];
    reorder.mutate(ids);
  }

  const editHead = editing && habits.length > 0 && (
    <>
      <h2 className="place text-[34px] leading-none">Edit</h2>
      <Button variant="ghost" onClick={() => setEditing(false)}>
        Done
      </Button>
    </>
  );

  return (
    <div>
      <h1 className="sr-only">Habits</h1>
      {wide && loaded && habits.length > 0 && (
        <Band>
          {editing ? (
            editHead
          ) : (
            <>
              <p className="place text-4xl leading-none">{monthLabel(today, today)}</p>
              <p className="flex items-end gap-8">
                <span aria-hidden="true" className="figure text-[72px]">
                  {doneToday}
                  <span className="text-muted"> / {habits.length}</span>
                </span>
                <span aria-hidden="true" className="text-muted">today</span>
                <span className="sr-only">{`${doneToday} of ${habits.length} today`}</span>
              </p>
            </>
          )}
        </Band>
      )}

      {waiting ? (
        <Spinner label="Loading your habits" />
      ) : isError && !hasData ? (
        <Problem onRetry={() => void refetch()}>Couldn&apos;t load your habits.</Problem>
      ) : (
        <>
          {!wide && editHead && <div className="mb-4 flex items-center justify-between gap-3">{editHead}</div>}
          {wide && !editing && habits.length > 0 && (
            <div aria-hidden="true" className={cn(DESK, "mb-2")}>
              <span />
              <div className="tnum grid text-center text-[13px] leading-5" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
                {days.map((d) => (
                  <span key={d} className={d === today ? "font-extrabold text-text" : "text-muted"}>
                    <span className="block">{weekdayInitial(d)}</span>
                    {Number(d.slice(8))}
                  </span>
                ))}
              </div>
            </div>
          )}
          {habits.length > 0 && (
            <div role="list" aria-label="Your habits" className={cn(editing && "lg:grid lg:grid-cols-2 lg:gap-x-[86px]")}>
              {habits.map((h, i) =>
                editing ? (
                  <EditHabitRow
                    key={h.id}
                    habit={h}
                    first={i === 0}
                    last={i === habits.length - 1}
                    locked={isUnsaved(h)}
                    canMove={!add.isPending}
                    onSave={(patch) => update.mutate({ id: h.id, ...patch })}
                    onMove={(by) => move(i, by)}
                    onDelete={() => remove.mutate(h.id)}
                  />
                ) : (
                  <Row
                    key={h.id}
                    habit={h}
                    days={days}
                    today={today}
                    off={timeOff}
                    {...(!long && { wide })}
                    locked={isUnsaved(h)}
                    onToggle={(date, done) => setDone.mutate({ id: h.id, date, done })}
                    onOpen={() => setOpenId(h.id)}
                  />
                ),
              )}
            </div>
          )}
          {!editing && habits.length > 0 && (
            <Button variant="ghost" className="text-muted decoration-dim hover:text-text" onClick={() => setEditing(true)}>
              Edit
            </Button>
          )}
          {(editing || habits.length === 0) && (
            <div className={cn("max-w-[560px]", habits.length > 0 && "border-t border-dim pt-6 lg:mt-6")}>
              {habits.length >= MAX_HABITS ? (
                <p className="text-muted">You can have up to {MAX_HABITS} habits.</p>
              ) : (
                <AddHabitForm first={habits.length === 0} onAdd={(habit) => add.mutate(habit)} />
              )}
            </div>
          )}
        </>
      )}
      <HabitMonthSheet
        // From the list, so its streak moves with a tick made in the sheet.
        habit={habits.find((h) => h.id === openId) ?? null}
        today={today}
        off={timeOff}
        onToggle={(id, date, done) => setDone.mutate({ id, date, done })}
        onEdit={() => {
          setOpenId(null);
          setEditing(true);
        }}
        onClose={() => setOpenId(null)}
      />
    </div>
  );
}
