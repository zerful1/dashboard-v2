import { useEffect, useId, useMemo, useRef, useState } from "react";
import { buddyLoadFor, loadFor, stepFor, STANDARD_PLATES_KG, type Load } from "@dashboard/shared";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NoFigure } from "@/components/ui/NoFigure";
import { useWide } from "@/hooks/useWide";
import { announce } from "@/lib/announce";
import { cn } from "@/lib/cn";
import { parseDecimal } from "@/lib/number";
import { PlateSleeve } from "./PlateSleeve";
import { readPrefs, writePrefs, type PlateMode } from "./platePrefs";

const kg = (n: number) => String(Math.round(n * 100) / 100);

/** A weight worth answering for: a number from 0 to 1000 kg (the cap bounds the plate search). */
const usable = (n: number | null): n is number => n !== null && n >= 0 && n <= 1000;

function Closest({ load }: { load: Extract<Load, { kind: "ok" }> }) {
  if (load.offByKg === 0) return null;
  return (
    <p className="mt-2 text-[0.9375rem] text-caution xl:col-span-2">
      Closest you can load: {kg(load.loadedKg)} kg, {kg(Math.abs(load.offByKg))} kg{" "}
      {load.offByKg < 0 ? "under" : "over"}
    </p>
  );
}

/** One side in words, like plates counted together: "2 × 20, 1.25 each side". */
function PlateWords({ plates }: { plates: number[] }) {
  return (
    <div className="text-[1.0625rem]">
      <ul aria-label="Plates each side" className="inline font-bold">
        {[...new Set(plates)].map((p) => {
          const n = plates.filter((q) => q === p).length;
          return (
            <li key={p} className="inline not-last:after:content-[',_']">
              {n > 1 ? `${n} × ${kg(p)}` : kg(p)}
            </li>
          );
        })}
      </ul>{" "}
      <span className="text-muted">each side</span>
    </div>
  );
}

const RESULT = "border-t border-raised pt-4 pb-[18px] lg:border-0 lg:pt-0 lg:pb-9";

/** One side as a huge figure, with what goes on the sleeve drawn and said. A desktop draws the bare sleeve until there is an
 *  answer: that half of the page would be empty. */
function Result({
  label,
  load,
  inner,
  outer = [],
  total,
  paired = false,
}: {
  label: string;
  load: Load | null;
  inner?: number[];
  outer?: number[];
  total?: boolean;
  paired?: boolean;
}) {
  const wide = useWide();
  const plates = load?.kind === "ok" ? load.plates : [];
  const size = cn("figure mt-3 text-[92px]", paired ? "lg:text-[clamp(92px,calc(100dvh-800px),150px)] short:mt-2 short:text-[72px]" : "lg:text-[150px]");
  return (
    <div className={cn(RESULT, paired ? "short:pb-5" : "xl:grid xl:grid-cols-[minmax(clamp(230px,21vw,330px),max-content)_minmax(0,1fr)] xl:items-end xl:gap-x-12")}>
      <div>
        <p className="lbl">{label}</p>
        {load === null && <p className={size}><NoFigure /></p>}
        {load?.kind === "below" && <p className="mt-2">Less than the machine on its own</p>}
        {load?.kind === "ok" && plates.length === 0 && <p className="mt-2">Just the machine</p>}
        {load?.kind === "ok" && plates.length > 0 && (
          <>
            <p className={cn(size, "mb-1.5 font-[250] whitespace-nowrap")}>
              {kg(load.perSideKg)}
              <small className="text-[1.625rem] text-muted"> kg</small>
            </p>
            {total && <p className="lbl mt-3">{kg(load.perSideKg * 2)} kg of plates</p>}
          </>
        )}
      </div>
      {(plates.length > 0 || (wide && !load)) && (
        <div className={cn("mt-2 min-w-0", paired && "lg:mt-4")}>
          <PlateSleeve inner={inner ?? plates} outer={outer} paired={paired} />
          {plates.length > 0 && <PlateWords plates={plates} />}
        </div>
      )}
      {load?.kind === "ok" && <Closest load={load} />}
    </div>
  );
}

function Sign({ plus }: { plus?: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d={plus ? "M0 9h18M9 0v18" : "M0 9h18"} />
    </svg>
  );
}

function Stepper({
  label,
  value,
  step,
  onChange,
}: {
  label: string;
  value: string;
  step: number;
  onChange: (v: string) => void;
}) {
  const id = useId();
  const nudge = (dir: 1 | -1) => {
    const now = parseDecimal(value) ?? 0;
    onChange(kg(Math.max(0, now + dir * step)));
  };
  const btn = "grid h-14 w-14 shrink-0 place-items-center hover:bg-raised";
  return (
    <div className="flex items-end gap-3 border-t border-raised pt-2.5 pb-3">
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="lbl block">
          {label}
        </label>
        <Input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          // An empty box counts as 0, as + and - do, and would otherwise be blank space.
          placeholder="0"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="figure h-[58px] border-b-0 text-[64px] font-[275] lg:h-[68px] lg:text-[76px]"
        />
      </div>
      <div className="flex">
        <button type="button" aria-label={`Less ${label}`} onClick={() => nudge(-1)} className={btn}>
          <Sign />
        </button>
        <button type="button" aria-label={`More ${label}`} onClick={() => nudge(1)} className={btn}>
          <Sign plus />
        </button>
      </div>
    </div>
  );
}

/** Each size's plate on the rack, height and width in pixels. */
const RACK: Record<number, [number, number]> = {
  25: [62, 22], 20: [55, 19], 15: [47, 17], 10: [40, 14], 5: [32, 12], 2.5: [25, 9], 1.25: [17, 9],
};

/** A weight and what it takes, as one thing to read out. */
function spokenLoad(total: number | null, load: Load | null): string {
  if (!load || total === null) return "";
  const side = load.kind === "below" ? "less than the machine" : load.plates.length === 0 ? "just the machine" : `${kg(load.perSideKg)} kg each side${load.offByKg === 0 ? "" : `, closest ${kg(load.loadedKg)} kg`}`;
  return `${kg(total)} kg, ${side}`;
}

export function PlatesTab() {
  const wide = useWide();
  const platesLabelId = useId();
  const [saved] = useState(readPrefs);
  const [mode, setMode] = useState<PlateMode>(saved.mode);
  const [start, setStart] = useState(saved.start);
  const [total, setTotal] = useState("");
  const [you, setYou] = useState("");
  const [buddy, setBuddy] = useState("");
  const [on, setOn] = useState<number[]>(saved.plates);
  const available = useMemo(() => STANDARD_PLATES_KG.filter((plate) => on.includes(plate)), [on]);
  const toggle = (p: number) => {
    if (on.includes(p) && on.length === 1) return;
    setOn(on.includes(p) ? on.filter((x) => x !== p) : [...on, p]);
  };
  useEffect(() => writePrefs({ mode, start, plates: available }), [mode, start, available]);
  const step = stepFor(available);
  // Left empty it is the 0 it shows. An empty total has no answer.
  const startKg = start.trim() === "" ? 0 : parseDecimal(start);
  const totalKg = parseDecimal(total);
  const youKg = parseDecimal(you);
  const buddyKg = parseDecimal(buddy);
  const shown = mode === "me" ? [startKg, totalKg] : [startKg, youKg, buddyKg];
  const tooBig = shown.some((n) => n !== null && n > 1000);
  const load = usable(startKg) && usable(totalKg) ? loadFor(startKg, totalKg, available) : null;
  const pair =
    usable(startKg) && usable(youKg) && usable(buddyKg)
      ? buddyLoadFor(startKg, youKg, buddyKg, available)
      : {
          you: usable(startKg) && usable(youKg) ? loadFor(startKg, youKg, available) : null,
          buddy: usable(startKg) && usable(buddyKg) ? loadFor(startKg, buddyKg, available) : null,
          swap: null,
        };
  // Only the screen shows the answer. Said once the typing or the pressing has stopped.
  const [mine, theirs] = [spokenLoad(youKg, pair.you), spokenLoad(buddyKg, pair.buddy)];
  const spoken = mode === "me" ? spokenLoad(totalKg, load) : [mine && `You ${mine}`, theirs && `Buddy ${theirs}`].filter(Boolean).join(". ");
  const said = useRef(spoken);
  useEffect(() => {
    if (spoken === said.current) return;
    const wait = setTimeout(() => {
      said.current = spoken;
      announce(spoken);
    }, 700);
    return () => clearTimeout(wait);
  }, [spoken]);
  const swap = pair.swap;
  const hasDashed = swap !== null && swap.outer.length > 0;
  /** A lifter's figure and sleeve; the heavier one's outer plates are drawn dashed. */
  const lifter = (who: "you" | "buddy") => {
    const name = who === "you" ? "You" : "Buddy";
    const inside = swap?.inside === who;
    const label = hasDashed ? `${name}, ${inside ? "solid" : "solid and dashed"}` : name;
    const moving = swap && !inside;
    return (
      <Result key={who} paired label={label} load={pair[who]} inner={moving ? swap.inner : undefined} outer={moving ? swap.outer : undefined} />
    );
  };
  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-[clamp(48px,7vw,130px)]">
      <div>
        <div role="group" aria-label="Mode" className="mb-2 flex gap-3">
          {(
            [
              ["me", "Just me"],
              ["buddy", "With a buddy"],
            ] as const
          ).map(([key, text]) => (
            <Button
              key={key}
              type="button"
              variant={mode === key ? "selected" : "subtle"}
              aria-pressed={mode === key}
              onClick={() => setMode(key)}
              className="px-0 text-[1.1875rem]"
            >
              {text}
            </Button>
          ))}
        </div>
        <Stepper label="Machine starts at" value={start} step={step} onChange={setStart} />
        {mode === "me" ? (
          <Stepper label="Total weight" value={total} step={step} onChange={setTotal} />
        ) : (
          <>
            <Stepper label="You" value={you} step={step} onChange={setYou} />
            <Stepper label="Buddy" value={buddy} step={step} onChange={setBuddy} />
          </>
        )}
        {tooBig && <p className="pb-3 text-muted">Up to 1000 kg</p>}
      </div>
      <div className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">
        {mode === "me" && !load && wide && <Result label="Each side" load={null} />}
        {mode === "me" && load?.kind === "below" && (
          <p className={RESULT}>Less than the machine on its own</p>
        )}
        {mode === "me" && load?.kind === "ok" &&
          (load.plates.length === 0 ? (
            <div className={RESULT}>
              <p>Just the machine</p>
              <Closest load={load} />
            </div>
          ) : (
            <Result label="Each side" load={load} total />
          ))}
        {mode === "buddy" && (
          <>
            {/* The one whose plates stay on comes first. Side by side on a desktop, or what to swap was under the window's edge. */}
            <div className="lg:grid lg:grid-cols-2 lg:gap-x-10">
              {swap?.inside === "buddy" ? [lifter("buddy"), lifter("you")] : [lifter("you"), lifter("buddy")]}
            </div>
            {swap && (
              <div className="border-t border-accent pt-3.5">
                {swap.outer.length === 0 ? (
                  <p className="text-muted">{youKg === buddyKg ? "Same weight" : "Same plates for both"}, nothing to swap</p>
                ) : (
                  <>
                    <p className="place text-[1.1875rem]">To swap</p>
                    <p className="mt-1">Take off or add {swap.outer.map(kg).join(", ")} each side</p>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </div>
      <div className="mt-[30px]">
        <h2 id={platesLabelId} className="place text-[1.1875rem]">
          Plates at your gym
        </h2>
        <div role="group" aria-labelledby={platesLabelId} className="mt-2 grid max-w-[480px] grid-cols-7 items-end">
          {STANDARD_PLATES_KG.map((p) => {
            const isOn = on.includes(p);
            // The only plate left on ignores taps: aria-disabled keeps it focusable, and it reads muted.
            const isLast = isOn && on.length === 1;
            const [height, width] = RACK[p]!;
            return (
              <button
                key={p}
                type="button"
                aria-pressed={isOn}
                aria-disabled={isLast || undefined}
                aria-label={`${kg(p)} kg plate`}
                onClick={() => toggle(p)}
                // On is a solid plate with its grooves; off is a dashed outline, still something to tap.
                className={cn(
                  "flex min-h-24 min-w-11 flex-col items-center justify-end gap-2 text-lg font-stretch-75% tabular-nums",
                  isOn && !isLast ? "text-text" : "text-muted",
                  isLast && "cursor-not-allowed",
                )}
              >
                <i
                  aria-hidden="true"
                  style={{ height, width }}
                  className={cn(
                    "flex justify-evenly border-[1.5px] bg-bg py-px",
                    isOn ? "border-text" : "border-dashed border-dim",
                  )}
                >
                  {isOn && [0, 1].map((n) => <b key={n} className="w-px bg-dim" />)}
                </i>
                {kg(p)}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
