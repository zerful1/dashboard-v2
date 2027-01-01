import { Tabs } from "@/components/ui/Tabs";
import { canFly } from "@/features/year/yearMap";
import { useToday } from "@/hooks/useToday";
import { useYear } from "@/hooks/useYear";

/** Where a phone's map goes: under its tabs, as tall as the text makes them, and above the trail. */
export const BETWEEN = "fixed inset-x-0 top-[calc(2.75rem+env(safe-area-inset-top))] bottom-[calc(64px+env(safe-area-inset-bottom))]";

export type Zoom = "year" | "weeks";
const VIEWS = [{ id: "pages", label: "Pages" }, { id: "days", label: "Days" }] as const;
const ZOOMS = [{ id: "year", label: "Year" }, { id: "weeks", label: "Weeks" }] as const;
const FLY = { id: "fly", label: "Fly" } as const;

interface Closeness {
  zoom: Zoom;
  onZoom: (zoom: Zoom) => void;
  /** In the air over the days, whichever way they were being looked at. */
  flying: boolean;
  onFly: (flying: boolean) => void;
}

/** How close the days are, and over them once there is land enough. */
function Zooms({ zoom, onZoom, flying, onFly }: Closeness) {
  const { map, weights, isPending } = useYear(useToday());
  // With no land there is nothing to come closer to.
  if (!map && !isPending) return null;
  return (
    <Tabs
      tabs={map && canFly(map, weights) ? [...ZOOMS, FLY] : ZOOMS}
      value={flying ? "fly" : zoom}
      onChange={(to) => {
        onFly(to === "fly");
        if (to !== "fly") onZoom(to);
      }}
    />
  );
}

/** A phone's two maps, the pages and the days, and how close the days are, on a line of its own in large text. Over the map: in high contrast the black behind the year's name reaches up here. */
export function MapTabs({ days, onDays, ...closeness }: Closeness & { days: boolean; onDays: (days: boolean) => void }) {
  return (
    <div className="arrive fixed inset-x-0 top-0 z-20 flex justify-between bg-bg px-side pt-[env(safe-area-inset-top)] large-text:flex-col lg:hidden">
      <Tabs tabs={VIEWS} value={days ? "days" : "pages"} onChange={(v) => onDays(v === "days")} />
      {days && <Zooms {...closeness} />}
    </div>
  );
}
