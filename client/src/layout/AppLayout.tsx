import { Suspense, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type MouseEvent } from "react";
import { Outlet, useLocation, useNavigate, useNavigationType } from "react-router-dom";
import { useOpenSheet } from "@/lib/openSheets";
import { useMotionSafe } from "@/lib/motion";
import { useViewport } from "@/hooks/useViewport";
import { useWide } from "@/hooks/useWide";
import { useToday } from "@/hooks/useToday";
import { LandProvider } from "@/land/LandProvider";
import { hasPlace, placeIndex } from "@/land/places";
import { OfflineBanner } from "@/components/ui/OfflineBanner";
import { DemoBanner } from "@/components/ui/DemoBanner";
import { NAV_ITEMS } from "./navItems";
import { PageFigures } from "./usePageFigures";
import { Trail } from "./Trail";
import { TrailHeader } from "./TrailHeader";
import { MapLayer } from "./MapLayer";
import { useBackClosesSheet } from "./useBackClosesSheet";
import { PagePanel } from "./PagePanel";
import { glide, hold } from "./glide";
import { usePanels } from "./usePanels";
import { useSwipe, type LetGo } from "./useSwipe";
import { useTapped } from "./useTapped";
import { DataAhead } from "./DataAhead";

/** The seven pages come in by address, since the strip keeps the open one's neighbours built too; any other address is an Outlet. */
export function AppLayout({ pages }: { pages?: Record<string, ComponentType> }) {
  const location = useLocation();
  const { pathname } = location;
  const navigationType = useNavigationType();
  const address = useMemo(() => ({ location, navigationType }), [location, navigationType]);
  const navigate = useNavigate();
  const view = useViewport();
  const wide = useWide();
  const safe = useMotionSafe();
  const [mapOpen, setMapOpen] = useState(false);
  const [day, setDay] = useState<string | null>(null);
  const onMap = () => setMapOpen((o) => !o);
  const closeMap = useCallback(() => setMapOpen(false), []);
  useBackClosesSheet();
  useOpenSheet(mapOpen, closeMap);

  const area = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const letGo = useRef<LetGo>({ dx: 0, speed: 0 });
  const here = hasPlace(pathname) ? pathname : null;
  // The menu goes at the tap, and on a phone the page with it. A desktop builds one page at a time, so there the old one
  // stays up until the new one is ready.
  const [at, tap] = useTapped(here);
  const soon = useDeferredValue(at);
  // A neighbour is laid out already. A page from further along takes a moment to bring out, so the menu goes ahead of it.
  const beside = at !== null && soon !== null && Math.abs(placeIndex(at) - placeIndex(soon)) === 1;
  const shown = wide ? here : beside ? at : soon;
  const placed = pages !== undefined && shown !== null;
  const index = placeIndex(shown ?? pathname);
  const go = useCallback(
    (i: number) => {
      tap(NAV_ITEMS[i]!.to);
      void navigate(NAV_ITEMS[i]!.to);
    },
    [navigate, tap],
  );
  const onGo = (e: MouseEvent, to: string) => {
    // These open the page in another tab and leave this one where it is.
    if (!(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) tap(to);
    closeMap();
  };
  // A desktop has nothing sliding past to fill a wait, so once a page is up the next one has to be ready to replace it.
  const [up, setUp] = useState(false);
  useEffect(() => setUp(true), []);
  const held = wide && up;
  const { panels, arrived, reach } = usePanels({ index, placed, wide, today: useToday(), location });
  const settle = useCallback((dx: number, speed: number) => glide(strip.current, dx, speed, arrived), [arrived]);
  useSwipe({ area, strip, letGo, index, go, settle, reach, enabled: !wide && !mapOpen });

  // The strip has already changed places; it starts from where the last page stood, or where the finger let go, and glides in.
  const was = useRef(index);
  useLayoutEffect(() => {
    if (was.current === index) return;
    const ahead = Math.sign(index - was.current);
    was.current = index;
    const { dx, speed } = letGo.current;
    letGo.current = { dx: 0, speed: 0 };
    if (safe && !wide) return settle(ahead * view.w + (dx || hold(strip.current)), speed);
    if (safe) {
      strip.current?.querySelector("[data-page]")?.animate?.(
        [{ transform: `translateX(${ahead * 40}px)`, opacity: 0.4 }, { opacity: 1, offset: 0.3 }, { transform: "none", opacity: 1 }],
        { duration: 200, easing: "cubic-bezier(.2,.8,.2,1)" },
      );
    }
    arrived();
  }, [index, safe, view.w, wide, arrived, settle]);

  return (
    <LandProvider>
      <DataAhead />
      <PageFigures wanted={wide || mapOpen}>
        {/* The header's `lg:block` must exactly complement the trail's and the map's `lg:hidden` (navBreakpoints.test). */}
        <div className="flex h-dvh flex-col bg-bg">
          <TrailHeader at={at} mapOpen={mapOpen} onMap={onMap} onGo={onGo} />
          <main inert={mapOpen} className="relative flex min-h-0 flex-1 flex-col">
            {/* Above the pages, not in them: "these numbers may be stale" holds all the way down, and while a page slides. */}
            <DemoBanner />
            <OfflineBanner />
            <div ref={area} className="relative min-h-0 flex-1 overflow-clip">
              <div ref={strip} className="absolute inset-0">
                <Suspense>
                  {panels.map((p) => (
                    <PagePanel key={p.index} {...p} address={p.open && placed && here === shown ? address : null} held={held} view={view} wide={wide} Page={pages![NAV_ITEMS[p.index]!.to]!} />
                  ))}
                  {!placed && <PagePanel index={index} slot={0} near open address={address} visit={0} held={held} view={view} wide={wide} named={shown !== null} Page={Outlet} />}
                </Suspense>
              </div>
            </div>
          </main>
          <Trail mapOpen={mapOpen} onMap={onMap} onGo={onGo} at={at} />
          {mapOpen && <MapLayer index={index} view={view} wide={wide} day={day} onDay={setDay} onClose={closeMap} />}
        </div>
      </PageFigures>
    </LandProvider>
  );
}
