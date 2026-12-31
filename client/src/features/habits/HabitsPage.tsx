import { useState } from "react";
import { lastSevenDays, MAX_HABITS, monthGrid, weekdayInitial } from "@dashboard/shared";
import type { HabitPatch } from "@/api/habits";
import { isUnsaved, useHabits } from "@/hooks/useHabits";
import { useComesBack } from "@/hooks/useComesBack";
import { useOneTap } from "@/hooks/useOneTap";
import { useTimeOff } from "@/hooks/useTimeOff";
import { useViewport } from "@/hooks/useViewport";
import { useWide } from "@/hooks/useWide";
import { Band } from "@/components/ui/Band";
import { Button } from "@/components/ui/Button";
import { sayMoved } from "@/components/ui/MoveButtons";
import { Problem } from "@/components/ui/Problem";
import { Spinner } from "@/components/ui/Spinner";
import { cn } from "@/lib/cn";
import { monthLabel } from "@/lib/dates";
import { takesFocus } from "@/lib/focusBack";
import { DESK, HabitRow, MonthHabitRow } from "./HabitRow";
import { EditHabitRow } from "./EditHabitRow";
import { AddHabitForm, type HabitDraft } from "./AddHabitForm";
import { HabitMonthSheet } from "./HabitMonthSheet";

/** Narrower than this, a month of days is too tight to press. */
const MONTH_FROM = 1280;
const NOTHING_TYPED: HabitDraft = { name: "", emoji: "", perWeek: null };
/** Editing starts at its heading. The button that starts it is under the list, a screen or more below. */
const startsHere = (heading: HTMLElement | null) => {
  takesFocus(heading);
  heading?.scrollIntoView?.({ block: "center" });
};

/** The Habits tab: each habit's streak and last 7 days (the whole month where there is room), its month, and editing. */
export function HabitsPage() {
  const { habits, today, isPending, isError, hasData, refetch, setDone, add, update, remove, reorder } = useHabits();
  // The weekly targets are lowered by it, so the rows wait for it.
  const { timeOff, isPending: offPending } = useTimeOff();
  const wide = useWide();
  const { w } = useViewport();
  const long = wide && w >= MONTH_FROM;
  const [editing, setEditing] = useState(false);
  const [editButton, closesEditing] = useComesBack();
  const [openId, setOpenId] = useState<string | null>(null);
  // Held here: the first habit's form goes as it is sent, and comes back if the save fails.
  const [draft, setDraft] = useState(NOTHING_TYPED);
  const oneTap = useOneTap();
  const week = lastSevenDays(today);
  // The first days of a month keep the last seven, so yesterday is always there to tick.
  const days = long ? [...week.filter((d) => d < `${today.slice(0, 7)}-01`), ...monthGrid(today.slice(0, 7)).days] : week;
  const Row = long ? MonthHabitRow : HabitRow;
  const waiting = isPending || offPending;
  const loaded = !waiting && !(isError && !hasData);
  const doneToday = habits.filter((h) => h.recent.includes(today)).length;

  function move(i: number, by: -1 | 1) {
    // A double tap's second half would land on the row that took this one's place, and move it back.
    if (!oneTap()) return;
    sayMoved(habits[i]!.name, by, habits[i + by]!.name);
    const ids = habits.map((h) => h.id);
    [ids[i], ids[i + by]] = [ids[i + by]!, ids[i]!];
    reorder.mutate(ids);
  }

  function addHabit(habit: Required<HabitPatch>) {
    const typed = draft;
    setDraft(NOTHING_TYPED);
    // Put back, unless something else has been typed by then. The toast says what failed.
    add.mutateAsync(habit).catch(() => setDraft((now) => (now === NOTHING_TYPED ? typed : now)));
  }

  const editHead = editing && habits.length > 0 && (
    <>
      <h2 ref={startsHere} tabIndex={-1} className="place text-[34px] leading-none outline-hidden">
        Edit habits
      </h2>
      <Button
        variant="ghost"
        onClick={() => {
          closesEditing();
          setEditing(false);
        }}
      >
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
        <Problem onRetry={() => void refetch()}>Couldn&apos;t load your habits</Problem>
      ) : (
        <>
          {!wide && editHead && <div className="mb-4 flex items-center justify-between gap-3">{editHead}</div>}
          {wide && !editing && habits.length > 0 && (
            // Stays while the rows pass under it. data-solid: the land fades out around it, so its black has no edge.
            <div aria-hidden="true" data-solid className={cn(DESK, "sticky top-0 z-10 -mx-2 -mt-2 bg-bg px-2 py-2 short:pb-1")}>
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
          {/* In edit mode on a desktop the form stands beside the list, which stays one column so up and down mean that. */}
          <div className={cn(editing && habits.length > 0 && "lg:grid lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start lg:gap-x-[clamp(40px,6vw,86px)]")}>
            {habits.length > 0 && (
              <div role="list" aria-label="Your habits">
                {habits.map((h, i) =>
                  editing ? (
                    <EditHabitRow
                      key={h.id}
                      habit={h}
                      first={i === 0}
                      last={i === habits.length - 1}
                      locked={isUnsaved(h)}
                      canMove={!add.isPending}
                      onSave={(patch) => update.mutateAsync({ id: h.id, ...patch }).catch(() => {})}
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
              <Button ref={editButton} variant="ghost" className="text-muted decoration-dim hover:text-text" onClick={() => setEditing(true)}>
                Edit habits
              </Button>
            )}
            {(editing || habits.length === 0) && (
              <div className={cn("max-w-[560px]", habits.length > 0 && "border-t border-dim pt-6 lg:border-raised lg:pt-5")}>
                {habits.length >= MAX_HABITS ? (
                  <p className="text-muted">You can have up to {MAX_HABITS} habits.</p>
                ) : (
                  <AddHabitForm first={habits.length === 0} draft={draft} onDraft={setDraft} onAdd={addHabit} />
                )}
              </div>
            )}
          </div>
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
