import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import { counted, halves, lastWorked, muscleMap, MUSCLES, MUSCLE_NAMES, muscleTotals, setWord, weeklySets, type Muscle, type MuscleMap as Figures, type SetCount, type ExerciseMuscles } from "@dashboard/shared";
import { Button } from "@/components/ui/Button";
import { Problem } from "@/components/ui/Problem";
import { Sheet } from "@/components/ui/Sheet";
import { Spinner } from "@/components/ui/Spinner";
import { useExerciseMuscles } from "@/hooks/useExerciseMuscles";
import { useMapBody } from "@/hooks/useMapBody";
import { useRetryFailed } from "@/hooks/useRetryFailed";
import { useSetCounts } from "@/hooks/useSetCounts";
import { useTimeOff } from "@/hooks/useTimeOff";
import { useToday } from "@/hooks/useToday";
import { shortDate } from "@/lib/dates";
import { useMotionSafe } from "@/lib/motion";
import { LiftDetailView } from "../stats/LiftDetailView";
import { MuscleMap } from "./MuscleMap";
import { WeekStacks } from "./WeekStacks";

type Span = "week" | "month";
const SPANS: { id: Span; label: string; said: string }[] = [
  { id: "week", label: "Last 7 days", said: "the last 7 days" },
  { id: "month", label: "4 weeks", said: "the last 4 weeks" },
];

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

/** One muscle's figure and the lifts it is made of, or, with none, when each lift that works it was last done. */
function Behind({ top, muscle, span, map, days, own, today, onLift }: {
  top: Ref<HTMLDivElement>;
  muscle: Muscle;
  span: Span;
  map: Figures;
  days: readonly SetCount[];
  own: readonly ExerciseMuscles[];
  today: string;
  onLift: (name: string) => void;
}) {
  const [n, total, lifts] = [map.perWeek[muscle], map.sets[muscle], map.lifts[muscle]];
  const past = total > 0 ? [] : lastWorked(days, own, muscle, today);
  const weeks = weeklySets(days, own, muscle, today, 12);
  const usual = map.usual && (map.usual[muscle] > 0 ? `, usually ${halves(map.usual[muscle])} a week` : ", usually none");
  return (
    <section aria-label={MUSCLE_NAMES[muscle]}>
      {/* Its margin is the map's own height on a phone, so the two come into view together. */}
      <div ref={top} className="flex scroll-mt-[min(520px,48vh)] scroll-mb-3 items-end gap-4 pb-[18px] lg:scroll-mt-14">
        <p className="figure -ml-[3px] text-[84px] lg:text-[128px]">{halves(n)}</p>
        <div className="min-w-0">
          <h2 className="place text-2xl">{MUSCLE_NAMES[muscle]}</h2>
          <p className="lbl tnum mt-[3px]">{map.averaged ? `${setWord(n)} a week, ${halves(total)} in all` : `${setWord(n)}${usual ?? ""}`}</p>
        </div>
      </div>
      {lifts.map((l) => (
        <button key={`${l.name} ${l.main}`} type="button" onClick={() => onLift(l.name)} className={ROW}>
          <span className={LIFT}>{l.name}</span>
          {!l.main && <span className="lbl tnum shrink-0">half of {l.sets}</span>}
          <span className="figure min-w-[22px] text-right text-[23px]">{halves(counted(l))}</span>
        </button>
      ))}
      {past.map((l) => (
        <button key={l.name} type="button" onClick={() => onLift(l.name)} className={ROW}>
          <span className={LIFT}>{l.name}</span>
          <span className="lbl tnum shrink-0">Last {shortDate(l.date, today)}</span>
        </button>
      ))}
      {weeks.some((n) => n > 0) ? (
        <div className="border-t border-raised pt-4 pb-3">
          <h3 className="place pb-4 text-[19px]">12 weeks</h3>
          <WeekStacks weeks={weeks} lit={span === "week" ? 1 : 4} today={today} />
        </div>
      ) : (
        <p className="border-t border-raised py-3 text-muted">No lift from the last 12 weeks works this.</p>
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
  const [span, setSpan] = useState<Span>("week");
  const [picked, setPicked] = useState<Muscle | null>(null);
  const [lift, setLift] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const safe = useMotionSafe();
  const top = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLParagraphElement>(null);
  // A muscle can be pressed with its figures out of sight: below a short screen's map, or up above the names at the foot.
  useEffect(() => {
    if (picked) top.current?.scrollIntoView?.({ block: "nearest", behavior: safe ? "smooth" : "auto" });
  }, [picked, safe]);
  // The word that unfolds the names goes with its focus, so that passes to the first of them.
  useEffect(() => {
    if (all) foot.current?.querySelectorAll("button")[FIRST]?.focus({ preventScroll: true });
  }, [all]);
  const map = useMemo(() => (counts && own ? muscleMap(counts, own, timeOff, today, span) : null), [counts, own, timeOff, today, span]);

  if (isError && !counts) return <Failed onRetry={retry} />;
  if (!own && !ownLoading) return <Failed onRetry={retry} />;
  // The body as well: drawn as one and then the other, it would look like a mistake.
  if (!counts || !own || !map || offPending || !sex) return <Spinner label="Loading your sets" />;

  const none = MUSCLES.filter((m) => map.sets[m] === 0);
  const most = MUSCLES.reduce((a, b) => (map.perWeek[b] > map.perWeek[a] ? b : a));
  const shown = picked ?? (map.perWeek[most] > 0 ? most : null);
  const said = SPANS.find((s) => s.id === span)!.said;
  // Sets can be logged and work nothing here, such as a neck curl's.
  const blank = map.logged ? `Nothing on the map in ${said}.` : counts.first ? `Nothing logged in ${said}.` : "Log some sets and the muscles they work will show here.";
  // With no number to press, the muscles worked before that, or only a tap on the drawing would look back at one.
  const before = none.length === MUSCLES.length ? muscleTotals(counts.days, own, "", today).sets : null;
  const named = before ? MUSCLES.filter((m) => before[m] > 0) : none;
  const folded = !all && named.length > NAMED;
  const words = (folded ? named.slice(0, FIRST) : named).map((m) => ({ text: MUSCLE_NAMES[m].toLowerCase(), go: () => setPicked(m) }));
  if (folded) words.push({ text: `${named.length - FIRST} more`, go: () => setAll(true) });

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,7.6fr)_minmax(0,4fr)] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-16">
      <div role="group" aria-label="Which sets" className="-mx-2.5 mb-2 flex lg:col-start-2 lg:mb-6">
        {SPANS.map((s) => (
          <Button key={s.id} type="button" variant={span === s.id ? "selected" : "subtle"} aria-pressed={span === s.id} onClick={() => setSpan(s.id)}>
            {s.label}
          </Button>
        ))}
      </div>
      <div className="lg:sticky lg:top-14 lg:col-start-1 lg:row-span-2 lg:row-start-1">
        <MuscleMap sex={sex} perWeek={map.perWeek} averaged={map.averaged} selected={shown} onSelect={setPicked} span={span} />
      </div>
      <div className="mt-6 lg:col-start-2 lg:mt-0">
        {shown && <Behind top={top} muscle={shown} span={span} map={map} days={counts.days} own={own} today={today} onLift={setLift} />}
        {(before || named.length > 0) && (
          <Foot ref={foot}>
            {before ? blank : "Nothing for "}
            {before && named.length > 0 && " Before that: "}
            <Words words={words} last={before ? "and" : "or"} />
          </Foot>
        )}
        {map.unplaced.length > 0 && (
          <Foot>
            Not on the map: <Words words={map.unplaced.map((name) => ({ text: name, go: () => setLift(name) }))} last="and" />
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
  <p ref={ref} className="no-halo border-t border-raised py-3 leading-8 text-muted">
    <span className="box-decoration-clone bg-bg">{children}</span>
  </p>
);
