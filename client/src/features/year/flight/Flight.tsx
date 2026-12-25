import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { daysBetweenISO, shiftISO, type BodyWeightEntry } from "@dashboard/shared";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { dayMonthLong } from "@/lib/dates";
import { useMotionSafe } from "@/lib/motion";
import type { YearMap } from "../yearMap";
import type { Lie } from "./camera";
import { averages, clamp, groundFrom, weekOf } from "./ground";
import { startScene, type Frame, type Scene, type Words } from "./scene";

/** How far a week is to scroll, in px. */
const PER_WEEK = 84;
/** Weeks for each key; ahead is up the screen, as on the map. */
const KEYS: Record<string, number> = { ArrowUp: 1, ArrowDown: -1, PageUp: 4, PageDown: -4, Home: -99, End: 99 };
/** The least room over the figure, in px. */
const SKY = 14;
const FADE_MS = 220;
const HALO = "[-webkit-text-stroke:6px_var(--color-bg)] [paint-order:stroke_fill]";

/** Everything named on the land: each month's record, and what the days off were for. */
function marksOf(map: YearMap) {
  const at = (day: number) => ({ weekday: day % 7, week: Math.floor(day / 7) });
  return [
    ...map.peaks.map((p) => ({ key: `r${p.i}`, ...at(p.i), tall: 1.35, figure: `${p.weightKg} kg`, name: p.exercise_name })),
    // A long spell is named in the middle of its water, a day or two on the day itself.
    ...map.off.map((o) => ({ key: `o${o.from}`, ...(o.to - o.from < 6 ? at(Math.floor((o.from + o.to) / 2)) : { weekday: 3, week: weekOf((o.from + o.to) / 2) }), tall: 0.1, figure: null, name: o.reason ?? "Time off" })),
  ];
}

/** The year's hills, flown over from the day the map was on up to today. Scroll or drag to fly by hand. */
export function Flight({ map: latest, weights, day, lie, landing, onDay, onLand, onGone, onFail }: {
  map: YearMap;
  weights: readonly BodyWeightEntry[];
  /** The day the map is on. */
  day: string;
  /** Where the flat map lies now, over the same ground as this. */
  lie: () => Lie;
  /** On its way back to the flat map. */
  landing: boolean;
  /** The day it was over as it left for the map. */
  onDay: (day: string) => void;
  /** Asks for the map back, where nothing else on the screen does. */
  onLand?: () => void;
  onGone: () => void;
  /** This device can't draw it. */
  onFail: () => void;
}) {
  const safe = useMotionSafe();
  // The land as it was on the way in: nothing moves under a flight.
  const [{ map, ground, kilos, hundreds, marks, start }] = useState(() => {
    const g = groundFrom(latest);
    const kg = averages(latest, weights);
    const [first, end, on] = [weekOf(g.first), weekOf(g.last), weekOf(daysBetweenISO(latest.start, day))];
    return {
      map: latest,
      ground: g,
      kilos: kg,
      // Three figures before the point need more room than two.
      hundreds: kg.some((v) => v !== null && v >= 99.95),
      marks: marksOf(latest),
      // From the day the map was on, unless that is so near today that there is nowhere to fly.
      start: end - on < 4 ? first : Math.max(first, on),
    };
  });
  const first = weekOf(ground.first);
  const weeks = weekOf(ground.last) - first;

  const host = useRef<HTMLDivElement>(null);
  const names = useRef<HTMLUListElement>(null);
  const figure = useRef<HTMLParagraphElement>(null);
  const said = useRef<HTMLParagraphElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const date = useRef<HTMLHeadingElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const scene = useRef<Scene | null>(null);
  const [shown, setShown] = useState(false);
  const [flying, setFlying] = useState(safe);
  const auto = useRef(safe);
  const setAuto = (on: boolean) => {
    auto.current = on;
    setFlying(on);
  };
  const [there, setThere] = useState(false);
  /** Where the last frame was, and where it is being taken to by hand. */
  const at = useRef({ week: start, day: -1, aim: start, turned: start, weighed: -9, told: null as boolean | null });
  /** Where the bar begins, on a screen of this size and with this date: on a narrow one a long date takes two lines. Reading it in every frame would lay the page out again. */
  const floor = useRef({ w: 0, h: 0, y: 0 });
  /** The scroll position set from here, so that it isn't taken for a finger's. */
  const placed = useRef(-9);

  const follow = (week: number) => {
    scroller.current!.scrollTop = placed.current = (week - first) * PER_WEEK;
  };

  const onFrame = ({ week, day: over, gliding, still, above, sky, point, w, h }: Frame): Words => {
    const [p, el] = [figure.current, scroller.current];
    const number = p?.firstElementChild as HTMLElement | undefined;
    if (!p || !number || !el || !date.current || !said.current || !bar.current) return { foot: 0, point: 0, floor: 0 };
    at.current.week = week;
    if (gliding) {
      at.current.aim = week;
      follow(week);
    }
    const kg = kilos[over] ?? null;
    if (over !== at.current.day) {
      at.current.day = over;
      date.current.textContent = over === ground.last ? "Today" : dayMonthLong(shiftISO(map.start, over), map.today);
      // It fades out where nothing was weighed, so it goes on saying what it said.
      if (kg !== null) number.textContent = kg.toFixed(1);
      setThere(over === ground.last);
      floor.current.w = 0;
    }
    if (kg !== null) at.current.weighed = week;
    // It stays while a few days without one go by, or it would flicker all year for someone who steps on the scale once a week.
    const told = kg !== null || (!still && Math.abs(week - at.current.weighed) < 0.7);
    if (told !== at.current.told) {
      at.current.told = told;
      number.style.opacity = String(Number(told));
      said.current.textContent = told ? "Weight, 7-day average" : "No weigh-in in 7 days";
    }
    if (floor.current.w !== w || floor.current.h !== h) floor.current = { w, h, y: (bar.current.offsetTop || h) - 8 };
    // Read out once it is still, not for every day it goes by.
    if (still) {
      el.setAttribute("aria-valuenow", String(over));
      el.setAttribute("aria-valuetext", `${date.current.textContent}, ${kg === null ? "no weigh-in in 7 days" : `${kg.toFixed(1)} kg`}`);
    }
    // It stands on the skyline with its feet behind the hills, but never its decimal point: that is clear of them by a hair.
    const full = Math.min(w * (hundreds ? 0.47 : 0.62), h * 0.46);
    const size = full * clamp((point - SKY) / full / 0.77, 0.4, 1);
    const top = Math.max(SKY, Math.min(sky - size * 0.64, point - size * 0.77));
    p.style.fontSize = `${full.toFixed(1)}px`;
    p.style.transform = `translateY(${top.toFixed(1)}px) scale(${(size / full).toFixed(3)})`;
    p.style.opacity = String(clamp(1 - above * 4, 0, 1));
    // Each figure is 0.44 of its height wide, and the point comes before the last of them.
    return { foot: told && above < 0.25 ? top + size * 0.76 : 0, point: size * 0.22 * (number.textContent.length - 3), floor: floor.current.y };
  };

  /** Down into the hills and off, whether for the first time or called back on its way up. */
  const leave = (s: Scene) => {
    scroller.current!.focus({ preventScroll: true });
    setShown(true);
    setAuto(safe);
    s.dive(true);
    s.cruise(safe);
  };

  // Asked for afresh: the map may be closer by the time it lands.
  const lies = useRef(lie);
  useLayoutEffect(() => {
    lies.current = lie;
  });
  useEffect(() => {
    let made: Scene | null = null;
    const begin = () => {
      if (!host.current || !names.current) return;
      const canvas = document.createElement("canvas");
      canvas.className = "h-full w-full";
      host.current.replaceChildren(canvas);
      const stands = [...names.current.children].map((el, i) => ({ ...marks[i]!, el: el as HTMLElement, name: el.firstElementChild as HTMLElement, pole: !!marks[i]!.figure }));
      made = startScene({ canvas, ground, marks: stands, lie: () => lies.current(), sway: safe, start, onFrame, onArrive: () => setAuto(false) });
      if (!made) return onFail();
      scene.current = made;
      follow(start);
      leave(made);
    };
    // After the next paint: making the hills takes a moment, and the word that was pressed should light first.
    let later: ReturnType<typeof setTimeout>;
    const frame = requestAnimationFrame(() => (later = setTimeout(begin)));
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(later);
      made?.stop();
      scene.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one flight, over the land it began with
  }, []);

  const was = useRef(landing);
  useEffect(() => {
    if (was.current === landing) return;
    was.current = landing;
    if (!scene.current) return onGone();
    if (!landing) return leave(scene.current);
    setAuto(false);
    scene.current.cruise(false);
    // The map comes out from under it on the day it was over, or stays as it was if that is where it began.
    if (at.current.day !== Math.round(start * 7 + 3)) onDay(shiftISO(map.start, at.current.day));
    scene.current.dive(false, () => setShown(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each change of mind
  }, [landing]);
  useEffect(() => {
    if (shown || !landing) return;
    const gone = setTimeout(onGone, FADE_MS);
    return () => clearTimeout(gone);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once it has faded
  }, [shown, landing]);

  /** By hand from here on. */
  const fly = (week: number) => {
    const a = at.current;
    a.aim = clamp(week, first, first + weeks);
    // Straight ahead again after a few weeks, or a look aside would stay for the rest of the year.
    if (Math.abs(a.aim - a.turned) > 3) scene.current?.level();
    setAuto(false);
    scene.current?.go(a.aim);
  };
  const press = () => {
    const s = scene.current;
    if (!s) return;
    setAuto(!flying);
    if (flying || !there) return s.cruise(!flying);
    // Up to the flat map, where every week looks the same, and down again at the start.
    s.level();
    s.dive(false, () => {
      s.go(first, true);
      follow(first);
      s.dive(true);
      // It may have been paused on the way up.
      s.cruise(auto.current);
    });
  };

  const onScroll = () => {
    const top = scroller.current!.scrollTop;
    // The browser rounds what it is given.
    if (Math.abs(top - placed.current) < 2) return;
    placed.current = -9;
    fly(first + top / PER_WEEK);
  };
  const onKeys = (e: KeyboardEvent) => {
    if (landing) return;
    if (e.key in KEYS) {
      fly(at.current.aim + KEYS[e.key]!);
      follow(at.current.aim);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") turn(e.key === "ArrowLeft" ? 0.3 : -0.3);
    else if (e.key === " ") press();
    else return;
    e.preventDefault();
  };

  // Sideways looks about. Up and down belong to the browser's own scrolling, except a mouse's, which has none.
  const finger = useRef<{ id: number; x: number; y: number } | null>(null);
  const turn = (by: number) => {
    at.current.turned = at.current.aim;
    scene.current?.turn(by);
  };
  const drag = {
    onPointerDown: (e: PointerEvent) => {
      finger.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
      // A touch catches it.
      if (flying) fly(at.current.week);
      if (e.pointerType === "mouse") e.currentTarget.setPointerCapture?.(e.pointerId);
    },
    onPointerMove: (e: PointerEvent) => {
      const f = finger.current;
      if (f?.id !== e.pointerId) return;
      turn((f.x - e.clientX) * 0.0042);
      if (e.pointerType === "mouse") scroller.current!.scrollTop -= e.clientY - f.y;
      finger.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    },
    onPointerUp: () => (finger.current = null),
    onPointerCancel: () => (finger.current = null),
  };

  return (
    <div inert={landing} className={cn("absolute inset-0 z-10 overflow-hidden bg-bg transition-opacity duration-200", !shown && "opacity-0")}>
      <p ref={figure} aria-hidden="true" className="figure pointer-events-none absolute inset-x-0 top-0 origin-top text-center leading-[.74] font-[200] tracking-[-.045em] will-change-transform">
        <span className="transition-opacity duration-300" />
      </p>
      <div ref={host} aria-hidden="true" className="absolute inset-0" />
      <ul ref={names} aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        {marks.map((m) => (
          <li key={m.key} className="group invisible absolute top-0 left-0 origin-top-left">
            <p className={cn("absolute bottom-1.5 left-0 w-max max-w-44 -translate-x-1/2 group-data-under:top-(--drop) group-data-under:bottom-auto text-center text-[13px] leading-[1.15] font-semibold text-balance lg:max-w-64 lg:text-base", HALO, !m.figure && "text-muted")} style={{ marginLeft: "var(--aside)" }}>
              {m.figure && <b className="figure mb-1 block text-[28px] font-[400] forced-color-adjust-auto! lg:text-[40px]">{m.figure}</b>}
              {m.name}
            </p>
            {m.figure && <i className="absolute -top-[3px] -left-[3px] h-1.5 w-1.5 rounded-full bg-accent" />}
          </li>
        ))}
      </ul>
      <div
        ref={scroller}
        role="slider"
        tabIndex={0}
        aria-label="Your year as hills. Up and down arrows fly by a week, left and right look about."
        aria-orientation="vertical"
        aria-valuemin={ground.first}
        aria-valuemax={ground.last}
        aria-valuenow={ground.first}
        onScroll={onScroll}
        onWheel={() => flying && fly(at.current.week)}
        onKeyDown={onKeys}
        {...drag}
        className="absolute inset-0 cursor-grab touch-pan-y touch-pinch-zoom overflow-x-hidden overflow-y-scroll overscroll-none outline-offset-[-3px] select-none [scrollbar-width:none] active:cursor-grabbing"
      >
        <div style={{ height: `calc(100% + ${Math.round(weeks * PER_WEEK)}px)` }} />
      </div>
      <div ref={bar} className={cn("pointer-events-none absolute inset-x-5 bottom-3 flex flex-wrap items-end gap-x-4 transition-opacity duration-200 lg:inset-x-(--m) lg:bottom-7", HALO, landing && "opacity-0")}>
        {/* Large text sends the buttons to a line of their own. */}
        <div className="min-w-0 flex-1 basis-40">
          <h2 ref={date} className="place text-2xl leading-tight lg:text-[40px]" />
          <p ref={said} className="text-sm text-muted lg:text-base" />
        </div>
        <div className="pointer-events-auto ml-auto flex shrink-0 gap-8">
          {onLand && (
            <Button variant="ghost" onClick={onLand}>
              Back to the map
            </Button>
          )}
          <Button variant="ghost" onClick={press}>
            {flying ? "Pause" : there ? "Fly again" : "Fly on"}
          </Button>
        </div>
      </div>
    </div>
  );
}
