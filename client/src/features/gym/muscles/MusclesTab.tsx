import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import { counted, halves, halvesOf, lastDay, lastWorked, MUSCLES, MUSCLE_NAMES, muscleFigures, setWord, weeklySets, wholeWeeks, type ExerciseMuscles, type Muscle, type MuscleFigures, type SetCount } from "@dashboard/shared";
import { Button } from "@/components/ui/Button";
import { Problem } from "@/components/ui/Problem";
import { Sheet } from "@/components/ui/Sheet";
import { Spinner } from "@/components/ui/Spinner";
import { useExerciseMuscles } from "@/hooks/useExerciseMuscles";
import { useMapBody } from "@/hooks/useMapBody";
import { useRetryFailed } from "@/hooks/useRetryFailed";
import { COUNTED_WEEKS, useSetCounts } from "@/hooks/useSetCounts";
import { useTimeOff } from "@/hooks/useTimeOff";
import { useToday } from "@/hooks/useToday";
import { shortDate } from "@/lib/dates";
import { useMotionSafe } from "@/lib/motion";
import { LiftDetailView } from "../stats/LiftDetailView";
import { MuscleMap } from "./MuscleMap";
import { WeekStacks } from "./WeekStacks";

const ROW = "group flex min-h-[46px] w-full items-center gap-3 border-t border-raised py-1.5 text-left";
const LIFT = "min-w-0 flex-1 font-semibold underline-offset-4 [overflow-wrap:anywhere] group-hover:lg:underline";
const WORD = "min-h-8 max-w-full text-left font-medium text-text underline decoration-dim decoration-1 underline-offset-4 [overflow-wrap:anywhere] [text-decoration-skip-ink:none]";
/** The most muscles named in a row, and how many of a longer list: after a first workout, 16 have had nothing. */
const NAMED = 8;
const FIRST = 6;

/** Words to press in a sentence: "traps, abs or obliques". */
function Words({ words, last }: { words: { text: string; go: () => void }[]; last: string }) {
  return words.map(({ text, go }, i) => (
    <Fragment key={text}>
      {i > 0 && (i === words.length - 1 ? ` ${last} ` : ", ")}
      <button type="button" onClick={go} className={WORD}>
        {text}
      </button>
    </Fragment>
  ));
}

/** "1½ sets", or "1½ sets a week" for an average over more than one. */
const setsOver = (n: number, weeks: number) => `${halves(n)} ${setWord(n)}${weeks > 1 ? " a week" : ""}`;

/** One muscle's figure and the lifts it is made of, or, with none, when each lift that works it was last done. */
function Behind({ top, muscle, weeks, map, days, own, today, onLift }: {
  top: Ref<HTMLDivElement>;
  muscle: Muscle;
  /** How many the figures are an average of. */
  weeks: number;
  map: MuscleFigures;
  days: readonly SetCount[];
  own: readonly ExerciseMuscles[];
  today: string;
  onLift: (name: string) => void;
}) {
  const [n, total, lifts] = [map.perWeek[muscle], map.sets[muscle], map.lifts[muscle]];
  const past = total > 0 ? [] : lastWorked(days, own, muscle, today);
  const stacks = weeklySets(days, own, muscle, today, COUNTED_WEEKS);
  const usual = map.usual && (map.usual[muscle] > 0 ? `, usually ${halves(map.usual[muscle])} a week` : ", usually none");
  // With days off left out, dividing by the whole of the weeks would not give the figure.
  const span = map.days < weeks * 7 ? `over ${map.days} days` : "in all";
  const said = weeks === 1 ? `${setWord(n)}${usual ?? ""}` : total > 0 ? `${setWord(n)} a week, ${halves(total)} ${span}` : `sets in ${weeks} weeks`;
  const parts = halvesOf(n, lifts.map(counted));
  return (
    <section aria-label={MUSCLE_NAMES[muscle]}>
      {/* The margins are the map's own height on a phone, and the first three lifts: only one on a short screen, or the number pressed would be gone. */}
      <div
        ref={top}
        className="flex scroll-mt-[min(520px,48vh)] scroll-mb-[58px] items-end gap-4 pb-[18px] lg:scroll-mt-14 lg:scroll-mb-[150px] lg:pt-5 [@media(min-height:740px)]:scroll-mb-[150px]"
      >
        {/* Its box is taller than its line, and would take the clicks meant for the words above it, or hide them in high contrast. */}
        <p className="figure pointer-events-none -ml-[3px] text-[84px] forced-color-adjust-none xl:text-[128px]">{halves(n)}</p>
        <div className="min-w-0">
          <h2 className="place text-2xl">{MUSCLE_NAMES[muscle]}</h2>
          <p className="lbl tnum mt-[3px]">{said}</p>
        </div>
      </div>
      {lifts.map((l, i) => {
        // Not of an average, which is rounded: half of 2½ would show as 1.
        const half = l.main ? null : weeks > 1 ? "halved" : `half of ${halves(l.sets)}`;
        return (
          <button
            key={`${l.name} ${l.main}`}
            type="button"
            aria-label={`${l.name}, ${parts[i]} ${setWord(parts[i]!)}${weeks > 1 ? " a week" : ""}${half ? `, ${half}` : ""}`}
            onClick={() => onLift(l.name)}
            className={ROW}
          >
            <span className={LIFT}>{l.name}</span>
            {half && <span className="lbl tnum shrink-0">{half}</span>}
            <span className="figure min-w-[22px] text-right text-[23px]">{parts[i]}</span>
          </button>
        );
      })}
      {past.map((l) => (
        <button key={l.name} type="button" onClick={() => onLift(l.name)} className={ROW}>
          <span className={LIFT}>{l.name}</span>
          <span className="lbl tnum shrink-0">Last {shortDate(l.date, today)}</span>
        </button>
      ))}
      {stacks.some((n) => n > 0) ? (
        <div className="border-t border-raised pt-4 pb-3">
          <h3 className="place pb-4 text-[19px]">{COUNTED_WEEKS} weeks</h3>
          <WeekStacks weeks={stacks} lit={weeks} today={today} />
        </div>
      ) : (
        <p className="border-t border-raised py-3 text-muted">No lift from the last {COUNTED_WEEKS} weeks works this.</p>
      )}
    </section>
  );
}

/** Gym's Muscles: how many sets each muscle had, drawn on a body, with the lifts behind each number. */
export function MusclesTab() {
  const today = useToday();
  const { counts, isError } = useSetCounts(today);
  const { own, isLoading: ownLoading } = useExerciseMuscles();
  const { timeOff, isPending: offPending } = useTimeOff();
  const sex = useMapBody();
  const retry = useRetryFailed();
  const [longer, setLonger] = useState(false);
  const [picked, setPicked] = useState<{ muscle: Muscle; pressed: boolean } | null>(null);
  const pick = (muscle: Muscle) => setPicked({ muscle, pressed: true });
  const [lift, setLift] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const safe = useMotionSafe();
  const top = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLParagraphElement>(null);
  // A muscle can be pressed with its figures out of sight: below a short screen's map, or up above the names at the foot.
  useEffect(() => {
    if (picked?.pressed) top.current?.scrollIntoView?.({ block: "nearest", behavior: safe ? "smooth" : "auto" });
  }, [picked, safe]);
  // The word that unfolds the names goes with its focus, so that passes to the first of them.
  useEffect(() => {
    if (all) foot.current?.querySelectorAll("button")[FIRST]?.focus({ preventScroll: true });
  }, [all]);
  // As many weeks as there are to average, up to 4, so a new account is not told what it does in 4.
  const whole = wholeWeeks(counts?.first ?? null, today);
  const weeks = longer && whole > 1 ? whole : 1;
  const map = useMemo(() => (counts && own ? muscleFigures(counts, own, timeOff, today, weeks) : null), [counts, own, timeOff, today, weeks]);

  if (isError && !counts) return <Failed onRetry={retry} />;
  if (!own && !ownLoading) return <Failed onRetry={retry} />;
  // The body as well: drawn as one and then the other, it would look like a mistake.
  if (!counts || !own || !map || offPending || !sex) return <Spinner label="Loading your sets" />;

  const none = MUSCLES.filter((m) => map.sets[m] === 0);
  const most = MUSCLES.reduce((a, b) => (map.perWeek[b] > map.perWeek[a] ? b : a));
  const shown = picked?.muscle ?? (map.perWeek[most] > 0 ? most : null);
  const open = (name: string) => {
    // Its muscle stays, or putting the lift right could make another the most worked, and swap this one away behind the sheet.
    setPicked((p) => p ?? (shown && { muscle: shown, pressed: false }));
    setLift(name);
  };
  const said = weeks > 1 ? `the last ${weeks} weeks` : "the last 7 days";
  // Sets can be logged and work nothing here, such as a neck curl's. After a long time away, none of the weeks looked at has any.
  const blank = map.logged
    ? `Nothing on the map in ${said}.`
    : counts.first
      ? `Nothing logged in ${counts.days.length ? said : `the last ${COUNTED_WEEKS} weeks`}.`
      : "Log some sets and the muscles they work will show here.";
  // With no number to press, what the last day worked, or only a tap on the drawing would look back at it.
  const empty = none.length === MUSCLES.length;
  const before = empty ? lastDay(counts.days, own, today) : null;
  const named = empty ? (before?.muscles ?? []) : none;
  const folded = !all && named.length > NAMED;
  const words = (folded ? named.slice(0, FIRST) : named).map((m) => ({ text: MUSCLE_NAMES[m].toLowerCase(), go: () => pick(m) }));
  if (folded) words.push({ text: `${named.length - FIRST} more`, go: () => setAll(true) });

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-10 xl:grid-cols-[minmax(0,7.6fr)_minmax(0,4fr)] xl:gap-x-16">
      {whole > 1 ? (
        <div role="group" aria-label="Which sets" className="-mx-2.5 mb-2 flex lg:col-start-2 lg:mb-6">
          {[1, whole].map((n) => (
            <Button key={n} type="button" variant={weeks === n ? "selected" : "subtle"} aria-pressed={weeks === n} onClick={() => setLonger(n > 1)}>
              {n > 1 ? `${n}-week average` : "Last 7 days"}
            </Button>
          ))}
        </div>
      ) : (
        <p className="mb-2 flex min-h-11 items-center text-muted lg:col-start-2 lg:mb-6">Last 7 days</p>
      )}
      {/* As tall as the figures beside it and all of it clear of the land, as the map moves down it while they scroll. */}
      <div data-solid className="lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:self-stretch">
        <div className="lg:sticky lg:top-14">
          <MuscleMap sex={sex} perWeek={map.perWeek} weeks={weeks} selected={shown} onSelect={pick} />
        </div>
      </div>
      <div className="mt-6 lg:col-start-2 lg:mt-0">
        {(empty || named.length > 0) && (
          <Foot ref={foot}>
            {empty ? blank : "Nothing for "}
            {before && (
              <>
                {" "}Last worked <span className="whitespace-nowrap">{shortDate(before.date, today)}</span>:{" "}
              </>
            )}
            <Words words={words} last={empty ? "and" : "or"} />
          </Foot>
        )}
        {/* What a screen reader hears of the muscle pressed: its figures change somewhere else on the page. */}
        <p role="status" className="sr-only">
          {picked?.pressed && `${MUSCLE_NAMES[picked.muscle]}, ${setsOver(map.perWeek[picked.muscle], weeks)}`}
        </p>
        {shown && <Behind top={top} muscle={shown} weeks={weeks} map={map} days={counts.days} own={own} today={today} onLift={open} />}
        {map.unplaced.length > 0 && (
          <Foot>
            Not on the map: <Words words={map.unplaced.map((name) => ({ text: name, go: () => open(name) }))} last="and" />
          </Foot>
        )}
      </div>
      <Sheet open={lift !== null} onClose={() => setLift(null)} title={lift ?? ""}>
        {lift !== null && <LiftDetailView key={lift} name={lift} today={today} />}
      </Sheet>
    </div>
  );
}

const Failed = ({ onRetry }: { onRetry: () => void }) => <Problem onRetry={onRetry}>Couldn&apos;t load your sets.</Problem>;

/** On black, not in a halo: the halo of each word would cover the comma or the underline beside it. */
const Foot = ({ ref, children }: { ref?: Ref<HTMLParagraphElement>; children: ReactNode }) => (
  <p ref={ref} className="no-halo border-t border-raised py-3 text-muted">
    <span className="box-decoration-clone bg-bg">{children}</span>
  </p>
);
