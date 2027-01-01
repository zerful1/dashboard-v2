import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { shiftISO } from "@dashboard/shared";
import { Button } from "@/components/ui/Button";
import { Problem } from "@/components/ui/Problem";
import { Spinner } from "@/components/ui/Spinner";
import { useRetryFailed } from "@/hooks/useRetryFailed";
import { useSize } from "@/hooks/useSize";
import { useToday } from "@/hooks/useToday";
import { useYear } from "@/hooks/useYear";
import type { Viewport } from "@/hooks/useViewport";
import { BETWEEN, type Zoom } from "@/layout/MapTabs";
import { cn } from "@/lib/cn";
import { useOpenSheet } from "@/lib/openSheets";
import { DayPanel } from "./DayPanel";
import type { Flight as FlightType } from "./flight/Flight";
import { FarMap, WeeksMap } from "./Maps";
import { useReading } from "./useReading";
import { GUTTER, useMaps } from "./useMaps";
import { YearHead } from "./YearHead";
import { canFly, within, type YearMap } from "./yearMap";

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
  const { Flight, up, down, fail } = useFlight(flying, onFly);
  // Yesterday to start with: it is whole, and today is on the pages.
  const picked = within(map, day ?? shiftISO(today, -1));
  const maps = useMaps(map, picked, { wide, zoom, up });
  const reading = useReading(map, picked, maps, { wide, onZoom, onDay, onEdit });
  const { root, land, size, lie } = maps;
  const [column, columnSize] = useSize<HTMLDivElement>({ w: 200, h: 0 });
  const name = picked.slice(0, 4);
  const farMap = <FarMap map={map} maps={maps} reading={reading} wide={wide} zoom={zoom} />;

  return (
    <>
      <div ref={root} inert={up} className="mx-auto flex h-full max-w-[1680px] flex-col max-lg:relative max-lg:overflow-y-auto sideways:grid sideways:pr-[max(0px,env(safe-area-inset-right)-1.25rem)] sideways:pl-[env(safe-area-inset-left)] sideways:grid-cols-[minmax(0,1fr)_minmax(290px,40%)] sideways:grid-rows-[auto_minmax(0,1fr)] lg:grid lg:grid-cols-[clamp(210px,20vw,320px)_minmax(0,1fr)_clamp(270px,25vw,400px)] lg:grid-rows-[auto_minmax(0,1fr)] lg:gap-x-[clamp(30px,3.6vw,68px)] lg:px-(--m) lg:pt-[30px]">
        <YearHead
          name={name}
          today={today}
          year={year}
          column={column}
          width={columnSize.w}
          most={wide ? 150 : view.h < 720 ? 58 : 78}
          editing={editing}
          onFly={wide && canFly(map, year.weights) ? () => onFly(true) : undefined}
        />

        <div ref={land} className="relative min-h-[200px] flex-1 large-text:min-h-[400px] sideways:col-start-1 sideways:min-h-0 lg:min-h-0 sideways:row-span-2 sideways:row-start-1 lg:static lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <div className="relative h-full">
            <div aria-hidden="true" className="absolute top-0 grid h-6 grid-cols-7 text-center text-[13px] leading-[14px] text-muted lg:leading-[22px]" style={{ left: GUTTER, width: Math.max(0, size.nearW) }}>
              {[..."MTWTFSS"].map((d, i) => (
                <span key={i}>{d}</span>
              ))}
            </div>
            {!wide && farMap}
            <WeeksMap map={map} maps={maps} reading={reading} wide={wide} zoom={zoom} />
          </div>
        </div>

        {wide && <div className="relative col-start-1 row-start-2 mb-7 min-h-0">{farMap}</div>}

        <DayPanel
          ref={maps.panel}
          date={picked}
          today={today}
          map={map}
          year={year}
          wide={wide}
          editing={editing}
          onEdit={onEdit}
          onDay={reading.pick}
          onOpen={onOpen}
        />
      </div>
      {Flight && <Flight map={map} weights={year.weights} day={picked} lie={lie} landing={!flying} onDay={reading.pick} onLand={wide ? () => onFly(false) : undefined} onGone={down} onFail={fail} />}
    </>
  );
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
    <section aria-label="Your year" className={cn("arrive z-10 bg-bg lg:top-[85px] lg:bottom-0", BETWEEN, "large-text:top-[calc(5.5rem+env(safe-area-inset-top))]")}>
      {isPending ? (
        <Spinner label="Loading your year" />
      ) : failed ? (
        <div className="px-side pt-6 lg:px-(--m)">
          <Problem onRetry={retry}>Couldn&apos;t load your year</Problem>
        </div>
      ) : map ? (
        <YearView key={String(wide)} {...props} map={map} year={year} today={today} editing={editing} onEdit={setEditing} onOpen={open} />
      ) : (
        <div className="flex h-full flex-col items-start justify-center gap-3.5 px-side lg:px-(--m)">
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
