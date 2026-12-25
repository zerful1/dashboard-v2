import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { shiftISO } from "@dashboard/shared";
import { Button } from "@/components/ui/Button";
import { Problem } from "@/components/ui/Problem";
import { Spinner } from "@/components/ui/Spinner";
import { useRetryFailed } from "@/hooks/useRetryFailed";
import { useSize, type Size } from "@/hooks/useSize";
import { useToday } from "@/hooks/useToday";
import { useYear } from "@/hooks/useYear";
import type { Viewport } from "@/hooks/useViewport";
import { CutTitle } from "@/land/CutTitle";
import { GATE_BOX } from "@/land/places";
import { BETWEEN, type Zoom } from "@/layout/MapTabs";
import { CORNERS } from "@/layout/TrailParts";
import { cn } from "@/lib/cn";
import { monthShort } from "@/lib/dates";
import { useMotionSafe } from "@/lib/motion";
import { useOpenSheet } from "@/lib/openSheets";
import { DayPanel } from "./DayPanel";
import { dotOf, drawYear } from "./drawYear";
import type { Flight as FlightType } from "./flight/Flight";
import { canFly, dayAt, monthStarts, spot, within, type YearMap } from "./yearMap";

/** Room for the months down the left of the land. */
const GUTTER = 38;
/** The rows of the closer survey. */
const ROW = { phone: 56, desk: 62 };
const STEPS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: 7, ArrowDown: -7, PageUp: 28, PageDown: -28 };
const NOWHERE: Size = { w: 0, h: 0 };

/** Four corners round a day. */
function Corners({ x, y, w, h }: { x: number; y: number; w: number; h: number }) {
  return CORNERS.map((c, i) => (
    <span
      key={c}
      className={cn("pointer-events-none absolute top-0 left-0 h-2 w-2 border-accent transition-transform duration-[140ms] ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none", c)}
      style={{ transform: `translate(${i % 2 ? x + w / 2 - 8 : x - w / 2}px,${i > 1 ? y + h / 2 - 8 : y - h / 2}px)` }}
    />
  ));
}

/** The land at one size: drawn again only when it or its size changes, never as a day is picked. */
function Land({ map, w, h, near }: { map: YearMap; w: number; h: number; near: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!host.current || w <= 0 || h <= 0) return;
    const canvas = drawYear(map, w, h, near);
    if (canvas) host.current.replaceChildren(canvas);
  }, [map, w, h, near]);
  const row = h / map.weeks;
  return (
    <div aria-hidden="true" className="pointer-events-none">
      <div ref={host} className="absolute top-0" style={{ left: GUTTER }} />
      {monthStarts(map).map((m) => (
        <span key={m.date} className={cn("absolute left-2.5 -translate-y-1/2 text-[13px] leading-none text-muted", !near && "lg:left-0")} style={{ top: Math.min((m.row + 0.5) * row, h - 8) }}>
          {monthShort(m.date)}
        </span>
      ))}
    </div>
  );
}

interface Props {
  view: Viewport;
  wide: boolean;
  zoom: Zoom;
  onZoom: (zoom: Zoom) => void;
  /** In the air over the land, whichever zoom is under it. */
  flying: boolean;
  onFly: (flying: boolean) => void;
  /** The day to start on; null is yesterday. */
  day: string | null;
  onDay: (day: string) => void;
}

const loadFlight = () => import("./flight/Flight");

/** The flight over the land, from the moment it is wanted until it is back on the map. Its code comes only then. */
function useFlight(flying: boolean, onFly: (flying: boolean) => void) {
  const [Flight, setFlight] = useState<typeof FlightType | null>(null);
  const [up, setUp] = useState(flying);
  if (flying && !up) setUp(true);
  const down = () => setUp(false);
  const fail = () => {
    down();
    onFly(false);
    toast.error("Couldn't draw the hills");
  };
  useEffect(() => {
    if (!up || Flight) return;
    let live = true;
    loadFlight().then(
      (m) => live && setFlight(() => m.Flight),
      () => live && fail(),
    );
    return () => void (live = false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when it is first wanted
  }, [up, Flight]);
  // Wanted and called off before its code came: there is nothing to wait for.
  if (up && !flying && !Flight) setUp(false);
  return { Flight: up ? Flight : null, up, down, fail };
}

/** The land is a calendar: a week to every row, newest at the top. Read any day of the year from it. */
function YearView({ map, year, today, view, wide, zoom, onZoom, flying, onFly, day, onDay, editing, onEdit, onOpen }: Props & {
  map: YearMap;
  year: Pick<ReturnType<typeof useYear>, "days" | "weights" | "timeOff">;
  today: string;
  /** The time off form is open. */
  editing: boolean;
  onEdit: (editing: boolean) => void;
  onOpen: (to: string, state?: object) => void;
}) {
  const safe = useMotionSafe();
  const { Flight, up, down, fail } = useFlight(flying, onFly);
  const root = useRef<HTMLDivElement>(null);

  const [land, landSize] = useSize<HTMLDivElement>(NOWHERE);
  const [far, farSize] = useSize<HTMLDivElement>(NOWHERE);
  const [column, columnSize] = useSize<HTMLDivElement>({ w: 200, h: 0 });
  const near = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);

  // Yesterday to start with: it is whole, and today is on the pages.
  const picked = within(map, day ?? shiftISO(today, -1));
  const size = {
    farW: farSize.w - GUTTER - (wide ? 4 : 12),
    farH: farSize.h,
    nearW: landSize.w - GUTTER - 12,
    row: wide ? ROW.desk : ROW.phone,
  };
  const nearH = size.row * map.weeks;
  const at = spot(map, picked);

  /** On a desktop, the part of the year the weeks beside it show. */
  const showFrame = () => {
    if (!frame.current || !near.current || !nearH) return;
    const k = size.farH / nearH;
    frame.current.style.transform = `translateY(${near.current.scrollTop * k}px)`;
    frame.current.style.height = `${Math.min(nearH, near.current.clientHeight) * k}px`;
  };
  const ready = landSize.w > 0;
  const placed = useRef(false);
  const followed = useRef(true);
  useLayoutEffect(() => {
    const el = near.current;
    if (!ready || !el) return;
    const top = at.row * size.row;
    const seen = top >= el.scrollTop - 1 && top + size.row <= el.scrollTop + el.clientHeight + 1;
    // Not after a tap on the weeks themselves: the row is under the finger.
    if (!placed.current || (!seen && followed.current)) {
      const to = top + size.row / 2 - el.clientHeight / 2;
      if (placed.current && safe && wide && !up) el.scrollTo?.({ top: to, behavior: "smooth" });
      else el.scrollTop = to;
    }
    placed.current = true;
    followed.current = true;
    showFrame();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when the day, the zoom or a size changes
  }, [ready, picked, zoom, landSize, farSize]);

  // Coming closer: both sheets stretch about the week that was touched.
  const was = useRef(zoom);
  useLayoutEffect(() => {
    if (was.current === zoom) return;
    was.current = zoom;
    const [n, f, s] = [near.current, far.current, sheet.current];
    if (wide || !n || !f || !s) return;
    const closer = zoom === "weeks";
    (closer ? n : f).focus({ preventScroll: true });
    if (!safe || !f.animate) return;
    const k = size.farH / nearH;
    const y = (at.row + 0.5) * size.row;
    const fy = y * k;
    const move = y - n.scrollTop - fy;
    const how = { duration: 320, easing: "cubic-bezier(.2,.8,.2,1)" };
    const [nearAt, farAt] = [`0 ${y}px`, `0 ${fy}px`];
    const small = { transformOrigin: nearAt, transform: `translateY(${-move}px) scaleY(${k})`, opacity: 0 };
    const large = { transformOrigin: farAt, transform: `translateY(${move}px) scaleY(${1 / k})`, opacity: 0 };
    const nearHere = { transformOrigin: nearAt, transform: "none", opacity: 1 };
    const farHere = { transformOrigin: farAt, transform: "none", opacity: 1 };
    s.animate(closer ? [small, nearHere] : [nearHere, small], how);
    f.animate((closer ? [farHere, large] : [large, farHere]).map((o) => ({ ...o, visibility: "visible" })), how);
    if (!closer) n.animate([{ visibility: "visible" }, { visibility: "visible" }], how);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each change of zoom
  }, [zoom]);

  const focused = useRef(false);
  useLayoutEffect(() => {
    if (!ready || focused.current) return;
    focused.current = true;
    (wide || zoom === "weeks" ? near : far).current?.focus({ preventScroll: true });
  }, [ready, wide, zoom, far]);

  // Back from a flight, the keys are the map's again.
  const wasUp = useRef(up);
  useLayoutEffect(() => {
    if (wasUp.current && !up) (wide || zoom === "weeks" ? near : far).current?.focus({ preventScroll: true });
    wasUp.current = up;
  }, [up, wide, zoom, far]);
  /** Where the land lies now, for a flight to lift off from it and settle on it. */
  const lie = () => {
    const from = root.current!.parentElement!.getBoundingClientRect();
    const close = wide || zoom === "weeks";
    const [el, w, h] = close ? [sheet.current!, size.nearW, nearH] : [far.current!, size.farW, size.farH];
    const { left, top } = el.getBoundingClientRect();
    return { x: left - from.left + GUTTER, y: top - from.top, w, h, dot: dotOf(close, h / map.weeks) };
  };

  const pick = (date: string) => {
    const next = within(map, date);
    if (next === picked) return;
    onEdit(false);
    onDay(next);
  };
  const onKeys = (e: KeyboardEvent) => {
    if (e.key in STEPS) {
      e.preventDefault();
      pick(shiftISO(picked, STEPS[e.key]!));
    } else if (e.key === "Enter" && e.currentTarget === far.current && !wide) onZoom("weeks");
  };
  /** The day under a finger. */
  const under = (e: { clientX: number; clientY: number }, box: RefObject<HTMLElement | null>, w: number, row: number) => {
    const r = box.current!.getBoundingClientRect();
    return dayAt(map, Math.floor((e.clientX - r.left - GUTTER) / (w / 7)), Math.floor((e.clientY - r.top) / row));
  };

  // A finger reads the year as it moves; a tap comes closer. On the click, not the lift, or the same tap also lands on the weeks.
  const finger = useRef<{ x: number; y: number; far: number } | null>(null);
  const tapped = useRef(false);
  const read = (e: PointerEvent) => pick(under(e, far, size.farW, size.farH / map.weeks));
  const drag = {
    onPointerDown: (e: PointerEvent) => {
      finger.current = { x: e.clientX, y: e.clientY, far: 0 };
      e.currentTarget.setPointerCapture?.(e.pointerId);
      read(e);
    },
    onPointerMove: (e: PointerEvent) => {
      const f = finger.current;
      if (!f) return;
      f.far = Math.max(f.far, Math.hypot(e.clientX - f.x, e.clientY - f.y));
      read(e);
    },
    onPointerUp: () => {
      tapped.current = !!finger.current && finger.current.far < 8;
      finger.current = null;
    },
    onPointerCancel: () => {
      finger.current = null;
      tapped.current = false;
    },
    onClick: () => {
      if (tapped.current && !wide) onZoom("weeks");
      tapped.current = false;
    },
  };

  const name = picked.slice(0, 4);
  const summary = useMemo(() => {
    const mine = (e: { date: string }) => e.date.startsWith(name) && e.date <= today;
    const kg = year.weights.filter(mine).sort((a, b) => a.date.localeCompare(b.date));
    return {
      workouts: new Set(year.days.sessions.filter(mine).map((s) => s.date)).size,
      change: kg.length > 1 ? kg[kg.length - 1]!.weight_kg - kg[0]!.weight_kg : null,
    };
  }, [name, today, year.weights, year.days]);

  const cell = size.farH / map.weeks;
  const [x, y] = [GUTTER + ((at.col + 0.5) * size.farW) / 7, (at.row + 0.5) * cell];
  const cross = "pointer-events-none absolute top-0 left-0 border-accent opacity-35 lg:hidden";

  return (
    <>
      <div ref={root} inert={up} className="mx-auto flex h-full max-w-[1680px] flex-col sideways:grid sideways:grid-cols-[minmax(0,1fr)_minmax(290px,40%)] sideways:grid-rows-[auto_minmax(0,1fr)] lg:grid lg:grid-cols-[clamp(210px,20vw,320px)_minmax(0,1fr)_clamp(270px,25vw,400px)] lg:grid-rows-[auto_minmax(0,1fr)] lg:gap-x-[clamp(30px,3.6vw,68px)] lg:px-(--m) lg:pt-[30px]">
        <div className={cn("flex items-end justify-between gap-4 px-5 pt-1.5 pb-2.5 sideways:col-start-2 lg:block lg:p-0 lg:pb-8", editing && "max-lg:hidden")}>
          <h1 className="sr-only">{name}</h1>
          <div ref={column} className="min-w-0 flex-1">
            <CutTitle rows={[name]} box={GATE_BOX} width={columnSize.w} most={wide ? 150 : view.h < 720 ? 58 : 78} />
          </div>
          <div className="text-right text-sm leading-none whitespace-nowrap lg:mt-3 lg:flex lg:gap-6 lg:text-left">
            <p>
              <span className="figure text-[27px] font-[350] lg:text-[34px]">{summary.workouts}</span>{" "}
              <span className="text-muted">{summary.workouts === 1 ? "workout" : "workouts"}</span>
            </p>
            {summary.change !== null && (
              <p className="mt-[9px] lg:mt-0">
                <span className="figure text-[27px] font-[350] lg:text-[34px]">
                  {summary.change < 0 ? "−" : "+"}
                  {Math.abs(summary.change).toFixed(1)}
                </span>{" "}
                <span className="text-muted">kg</span>
              </p>
            )}
          </div>
          {wide && canFly(map, year.weights) && (
            <Button variant="ghost" className="mt-3" onClick={() => onFly(true)}>
              Fly over it
            </Button>
          )}
        </div>

        <div ref={land} className="relative min-h-0 flex-1 sideways:col-start-1 sideways:row-span-2 sideways:row-start-1 lg:static lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <div className="relative h-full">
            <div aria-hidden="true" className="absolute top-0 grid h-6 grid-cols-7 text-center text-[13px] leading-[22px] text-muted" style={{ left: GUTTER, width: Math.max(0, size.nearW) }}>
              {[..."MTWTFSS"].map((d, i) => (
                <span key={i}>{d}</span>
              ))}
            </div>
            {!wide && farMap()}
            <div
              ref={near}
              tabIndex={0}
              role="application"
              aria-label="Weeks. Arrow keys move by a day or a week."
              inert={!wide && zoom === "year"}
              onKeyDown={onKeys}
              onScroll={showFrame}
              className={cn("absolute inset-x-0 top-6 bottom-0 touch-pan-y touch-pinch-zoom overflow-x-hidden overflow-y-auto overscroll-contain outline-offset-[-3px] [scrollbar-width:none]", !wide && zoom === "year" && "invisible")}
            >
              <div
                ref={sheet}
                className="relative cursor-pointer"
                style={{ height: nearH }}
                onClick={(e) => {
                  followed.current = false;
                  pick(under(e, sheet, size.nearW, size.row));
                }}
              >
                <Land map={map} w={size.nearW} h={nearH} near />
                <Corners x={GUTTER + ((at.col + 0.5) * size.nearW) / 7} y={(at.row + 0.5) * size.row - 9} w={size.nearW / 7 - 2} h={size.row - 18} />
              </div>
            </div>
          </div>
        </div>

        {wide && <div className="relative col-start-1 row-start-2 mb-7 min-h-0">{farMap()}</div>}

        <DayPanel
          date={picked}
          today={today}
          map={map}
          year={year}
          wide={wide}
          narrow={view.w < 1300}
          editing={editing}
          onEdit={onEdit}
          onDay={pick}
          onOpen={onOpen}
        />
      </div>
      {Flight && <Flight map={map} weights={year.weights} day={picked} lie={lie} landing={!flying} onDay={pick} onLand={wide ? () => onFly(false) : undefined} onGone={down} onFail={fail} />}
    </>
  );

  /** The whole year: over the weeks on a phone, beside them on a desktop. */
  function farMap() {
    return (
      <div
        ref={far}
        tabIndex={0}
        role="application"
        aria-label="The whole year. Arrow keys move by a day or a week."
        inert={!wide && zoom !== "year"}
        onKeyDown={onKeys}
        {...drag}
        className={cn("absolute cursor-crosshair touch-none overflow-hidden outline-offset-[-3px]", wide ? "inset-0" : "inset-x-0 top-6 bottom-0", !wide && zoom !== "year" && "invisible")}
      >
        <Land map={map} w={size.farW} h={size.farH} near={false} />
        <span className={cn(cross, "h-full border-l")} style={{ transform: `translateX(${x}px)` }} />
        <span className={cn(cross, "w-full border-t")} style={{ transform: `translateY(${y}px)` }} />
        {wide ? <div ref={frame} className="pointer-events-none absolute top-0 border border-accent" style={{ left: GUTTER - 2, right: 1 }} /> : <Corners x={x} y={y} w={26} h={26} />}
      </div>
    );
  }
}

/** Your year on the map, once it has loaded. */
export function YearScreen({ onClose, ...props }: Props & { onClose: () => void }) {
  const { wide, zoom, onZoom, flying, onFly } = props;
  const today = useToday();
  const { map, isPending, failed, ...year } = useYear(today);
  const navigate = useNavigate();
  const retry = useRetryFailed();
  const [editing, setEditing] = useState(false);
  const closer = !wide && zoom === "weeks";
  useOpenSheet(closer, () => onZoom("year"));
  useOpenSheet(editing, () => setEditing(false));
  useOpenSheet(flying, () => onFly(false));

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (flying) onFly(false);
      else if (editing) setEditing(false);
      else if (closer) onZoom("year");
      else onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [editing, closer, onZoom, flying, onFly, onClose]);

  const open = (to: string, state?: object) => {
    onClose();
    void navigate(to, { state });
  };
  return (
    <section aria-label="Your year" className={cn("arrive z-10 bg-bg lg:top-[85px] lg:bottom-0", BETWEEN)}>
      {isPending ? (
        <Spinner label="Loading your year" />
      ) : failed ? (
        <div className="px-5 pt-6 lg:px-(--m)">
          <Problem onRetry={retry}>Couldn&apos;t load your year.</Problem>
        </div>
      ) : map ? (
        <YearView key={String(wide)} {...props} map={map} year={year} today={today} editing={editing} onEdit={setEditing} onOpen={open} />
      ) : (
        <div className="flex h-full flex-col items-start justify-center gap-3.5 px-5 lg:px-(--m)">
          <h1 className="place text-[34px] font-[850] tracking-[-0.03em] lg:text-[64px]">No land yet</h1>
          <p className="text-muted">Each weigh-in draws a little more of it.</p>
          <Button className="mt-2.5" onClick={() => open("/weight")}>
            Log a weigh-in
          </Button>
        </div>
      )}
    </section>
  );
}
