import { Tabs } from "@/components/ui/Tabs";

/** Where a phone's map goes: under its tabs and above the trail. */
export const BETWEEN = "fixed inset-x-0 top-[calc(44px+env(safe-area-inset-top))] bottom-[calc(64px+env(safe-area-inset-bottom))]";

export type Zoom = "year" | "weeks";
const VIEWS = [{ id: "pages", label: "Pages" }, { id: "days", label: "Days" }] as const;
const ZOOMS = [{ id: "year", label: "Year" }, { id: "weeks", label: "Weeks" }] as const;

/** A phone's two maps, the pages and the days, and how close the days are. Over the map: in high contrast the black behind the year's name reaches up here. */
export function MapTabs({ days, onDays, zoom, onZoom }: { days: boolean; onDays: (days: boolean) => void; zoom: Zoom; onZoom: (zoom: Zoom) => void }) {
  return (
    <div className="arrive fixed inset-x-0 top-0 z-20 flex justify-between bg-bg px-5 pt-[env(safe-area-inset-top)] lg:hidden">
      <Tabs tabs={VIEWS} value={days ? "days" : "pages"} onChange={(v) => onDays(v === "days")} />
      {days && <Tabs tabs={ZOOMS} value={zoom} onChange={onZoom} />}
    </div>
  );
}
