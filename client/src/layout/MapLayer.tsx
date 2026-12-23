import { useEffect, useState } from "react";
import { YearScreen } from "@/features/year/YearScreen";
import type { Viewport } from "@/hooks/useViewport";
import { MapTabs, type Zoom } from "./MapTabs";
import { WholeMap } from "./WholeMap";

/** What the map button opens: on a phone the seven pages, with your days a tab away; on a desktop, your days. */
export function MapLayer({ index, view, wide, day, onDay, onClose }: {
  index: number;
  view: Viewport;
  wide: boolean;
  /** The day read last time, so the way back from a page is to where you were. */
  day: string | null;
  onDay: (day: string) => void;
  onClose: () => void;
}) {
  const [days, setDays] = useState(false);
  const [zoom, setZoom] = useState<Zoom>("year");
  // Focus goes back to the button that opened it.
  useEffect(() => {
    const from = document.activeElement;
    return () => {
      if (from instanceof HTMLElement && from.isConnected) from.focus({ preventScroll: true });
    };
  }, []);
  return (
    <>
      {!wide && <MapTabs days={days} onDays={setDays} zoom={zoom} onZoom={setZoom} />}
      {wide || days ? (
        <YearScreen view={view} wide={wide} zoom={zoom} onZoom={setZoom} day={day} onDay={onDay} onClose={onClose} />
      ) : (
        <WholeMap index={index} view={view} onClose={onClose} />
      )}
    </>
  );
}
