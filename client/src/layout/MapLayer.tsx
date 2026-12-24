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
  const [flying, setFlying] = useState(false);
  const show = (on: boolean) => {
    setDays(on);
    setFlying(false);
  };
  // A tablet turned, or a window made narrower, is another screen: the days stay, and a flight over them ends.
  const [was, setWas] = useState(wide);
  if (was !== wide) {
    setWas(wide);
    show(true);
  }
  // Focus goes back to the button that opened it, read as this is drawn: the map takes focus before any effect here runs.
  const [from] = useState(() => document.activeElement);
  useEffect(
    () => () => {
      if (from instanceof HTMLElement && from.isConnected) from.focus({ preventScroll: true });
    },
    [from],
  );
  return (
    <>
      {!wide && <MapTabs days={days} onDays={show} zoom={zoom} onZoom={setZoom} flying={flying} onFly={setFlying} />}
      {wide || days ? (
        <YearScreen view={view} wide={wide} zoom={zoom} onZoom={setZoom} flying={flying} onFly={setFlying} day={day} onDay={onDay} onClose={onClose} />
      ) : (
        <WholeMap index={index} view={view} onClose={onClose} />
      )}
    </>
  );
}
