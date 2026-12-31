import { useId, useState } from "react";
import { lastSevenDays, type StripDay, type WeekStrip as Strip } from "@dashboard/shared";
import { Step } from "@/components/ui/Step";
import { prettyDate, rangeLabel, spokenDate } from "@/lib/dates";
import { alongRow } from "@/lib/arrows";
import { FOCUS } from "@/lib/focus";
import { cn } from "@/lib/cn";
import { n0 } from "@/lib/number";

/** "2.3k" from 1,000 up, whole numbers below: the number under a bar. */
export function shortKcal(kcal: number): string {
  return kcal >= 1000 ? `${(Math.round(kcal / 100) / 10).toFixed(1)}k` : String(kcal);
}

/** The day button's name: the date, then only what is known about it. */
function spoken(date: string, d: StripDay | undefined, known: boolean): string {
  const when = spokenDate(date);
  if (!d || !known) return when;
  if (d.kcal === null) return `${when}: nothing logged`;
  const parts = [`${n0(d.kcal)} kcal`];
  if (d.over && d.target) parts.push(`${n0(d.kcal - d.target.calories)} over target`);
  if (d.protein !== null) parts.push(d.target ? `protein ${d.protein} of ${d.target.protein_g} g` : `protein ${d.protein} g`);
  return `${when}: ${parts.join(", ")}`;
}

interface Props {
  /** The strip's last day. */
  end: string;
  today: string;
  /** The day open on the page. */
  open: string;
  /** Null until the days and targets have loaded: the strip claims nothing. */
  strip: Strip | null;
  failed: boolean;
  /** Today's column comes from yesterday's answer (offline on a new day): unknown, not empty. */
  todayUnknown: boolean;
  onOpen: (date: string) => void;
  onPrev: () => void;
  onNext: () => void;
}

/** Food's 7-day strip: each day's kcal against its own target, and the day picker, in plain elements. */
export function WeekStrip({ end, today, open, strip, failed, todayUnknown, onOpen, onPrev, onNext }: Props) {
  const labelId = useId();
  const dates = lastSevenDays(end);
  /** The day Tab stops at: the last one it was on, else the open one, or the newest of another week. */
  const [stop, setStop] = useState("");
  const first = [stop, open].find((d) => dates.includes(d)) ?? end;
  const label = end === today ? "Last 7 days" : rangeLabel(dates[0]!, end, today);
  // One scale for the week: the biggest of every day's kcal and target.
  const scale = strip ? Math.max(0, ...strip.days.map((d) => Math.max(d.kcal ?? 0, d.target?.calories ?? 0))) : 0;
  /** A week without a single bar says so, as Insights does. Blank, it looked like a chart that had failed. */
  const none = !!strip && !todayUnknown && strip.days.every((d) => d.kcal === null);
  const pct = (n: number) => `${(n / scale) * 100}%`;

  return (
    <section>
      {failed ? (
        <p className="py-6 text-muted">Couldn&apos;t load the week</p>
      ) : (
        <div role="toolbar" aria-labelledby={labelId} onKeyDown={(e) => alongRow(e, "button")} className="relative -mx-1.5 grid grid-cols-7">
          {none && (
            <p aria-hidden="true" className="absolute inset-x-1.5 top-12 text-center text-muted">
              No food logged
            </p>
          )}
          {dates.map((date, i) => {
            const d = strip?.days[i];
            const known = !!d && !(d.inProgress && todayUnknown);
            const logged = known && d!.kcal !== null;
            const selected = date === open;
            const ink = selected ? "bg-accent" : "bg-muted";
            return (
              <button
                key={date}
                type="button"
                aria-pressed={selected}
                aria-label={spoken(date, d, known)}
                tabIndex={date === first ? 0 : -1}
                onFocus={() => setStop(date)}
                onClick={() => onOpen(date)}
                className={cn(
                  "relative h-39 min-w-0",
                  // A tint: the open day is the selected item in a set.
                  selected ? "halo halo-tint-10" : "hover:bg-accent/5",
                  selected && (none ? "before:absolute before:inset-x-0 before:bottom-0 before:h-12 before:bg-accent/10" : "bg-accent/10"),
                  FOCUS,
                )}
              >
                <span aria-hidden="true" className="absolute inset-x-0 bottom-11 h-24">
                  {logged && scale > 0 && (
                    <>
                      {/* Data ink up to the target, amber stripes past it. */}
                      <span
                        data-part="fill"
                        className={cn("absolute bottom-0 left-1/2 w-[18px] -translate-x-1/2", ink)}
                        style={{ height: pct(d!.over ? d!.target!.calories : d!.kcal!) }}
                      />
                      {d!.over && (
                        <span
                          data-part="over"
                          className="bar-over absolute left-1/2 w-[18px] -translate-x-1/2"
                          style={{ bottom: pct(d!.target!.calories), height: pct(d!.kcal! - d!.target!.calories) }}
                        />
                      )}
                      {d!.target && (
                        // A done mark over the bar, hollow when protein fell short.
                        <span
                          data-part="protein"
                          className={cn(
                            "absolute left-1/2 h-[7px] w-[7px] -translate-x-1/2 rounded-full",
                            d!.proteinHit ? "bg-accent" : "border border-muted bg-bg",
                          )}
                          style={{ bottom: `calc(${pct(d!.kcal!)} + 6px)` }}
                        />
                      )}
                    </>
                  )}
                  {known && d!.target && scale > 0 && (
                    <span
                      data-part="target"
                      className="absolute inset-x-0 border-t border-dashed border-muted"
                      style={{ bottom: pct(d!.target.calories) }}
                    />
                  )}
                </span>
                <span
                  aria-hidden="true"
                  className={cn(
                    "figure absolute inset-x-0 bottom-6 h-[15px] text-[15px] font-normal tracking-normal",
                    known && d!.over ? "text-caution" : "text-muted",
                  )}
                >
                  {known && (d!.kcal === null ? <span className="text-dim">—</span> : shortKcal(d!.kcal))}
                </span>
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute inset-x-0 bottom-1 text-[13px] whitespace-nowrap max-[360px]:text-[12px] lg:max-xl:font-stretch-[75%]",
                    selected ? "font-extrabold text-text font-stretch-[115%] max-[360px]:font-stretch-[85%] lg:max-xl:font-stretch-[85%]" : "text-muted max-[360px]:font-stretch-[85%]",
                  )}
                >
                  {date === today ? "Today" : prettyDate(date).replace(",", "").split(" ").slice(0, 2).join(" ")}
                </span>
              </button>
            );
          })}
        </div>
      )}
      <div className="mt-1 flex items-center justify-between gap-2">
        <p className="tnum flex flex-wrap gap-x-4 text-muted">
          <span id={labelId} aria-live="polite">{label}</span>{" "}
          {strip && !failed && strip.over !== null && <span>{strip.over === 0 ? "none over" : `${strip.over} over`}</span>}{" "}
          {strip && !failed && strip.avg !== null && <span>avg {n0(strip.avg)}</span>}
        </p>
        <div className="-mr-3 flex shrink-0">
          <Step label="Previous week" back onClick={onPrev} />
          <Step label="Next week" end={end >= today} onClick={onNext} />
        </div>
      </div>
    </section>
  );
}
