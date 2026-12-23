import { Suspense, useCallback, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { useOpenSheet } from "@/lib/openSheets";
import { useMotionSafe } from "@/lib/motion";
import { useViewport } from "@/hooks/useViewport";
import { useWide } from "@/hooks/useWide";
import { LandProvider } from "@/land/LandProvider";
import { PhoneLand, SLIDE } from "@/land/PhoneLand";
import { DeskLand } from "@/land/DeskLand";
import { PlaceName } from "@/land/PlaceName";
import { boxOf, hasPlace, placeIndex, stepBetween } from "@/land/places";
import { Spinner } from "@/components/ui/Spinner";
import { OfflineBanner } from "@/components/ui/OfflineBanner";
import { DemoBanner } from "@/components/ui/DemoBanner";
import { NAV_ITEMS } from "./navItems";
import { PageFigures } from "./usePageFigures";
import { Trail } from "./Trail";
import { TrailHeader } from "./TrailHeader";
import { MapLayer } from "./MapLayer";
import { useBackClosesSheet } from "./useBackClosesSheet";
import { useSwipe } from "./useSwipe";
import { useTapped } from "./useTapped";
import { DataAhead } from "./DataAhead";

export function AppLayout() {
  const { pathname } = useLocation();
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

  const main = useRef<HTMLElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const land = useRef<HTMLDivElement>(null);
  const here = hasPlace(pathname) ? pathname : null;
  // The menu goes at the tap. On a phone the land and the name go with it, and the page's own content follows when it is
  // built; a desktop has no land sliding past to fill the gap, so the old page stays up until then.
  const [at, tap] = useTapped(here);
  const shown = wide ? here : at;
  const waiting = shown !== here;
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
  useSwipe({ main, page, land, index, go, enabled: !wide && !mapOpen });

  // A new page starts at its top and comes in from its own side of the map, as the land slides.
  const was = useRef(index);
  useLayoutEffect(() => {
    if (was.current === index) return;
    const [sx, sy] = stepBetween(was.current, index);
    const ahead = Math.sign(index - was.current);
    was.current = index;
    if (main.current) main.current.scrollTop = 0;
    if (!safe) return;
    const start = wide ? `translateX(${ahead * 40}px)` : `translate(${sx * view.w * 0.5}px,${sy * 120}px)`;
    // Never from nothing: the old page has already gone, so that would be an empty frame. Readable well before it stops.
    page.current?.animate?.([{ transform: start, opacity: 0.4 }, { opacity: 1, offset: 0.3 }, { transform: "none", opacity: 1 }], wide ? { ...SLIDE, duration: 200 } : SLIDE);
  }, [index, safe, view.w, wide]);

  return (
    <LandProvider>
      <DataAhead />
      <PageFigures wanted={wide || mapOpen}>
        {/* The header's `lg:block` must exactly complement the trail's and the map's `lg:hidden` (navBreakpoints.test). */}
        <div className="flex h-dvh flex-col bg-bg">
          <TrailHeader at={at} mapOpen={mapOpen} onMap={onMap} onGo={onGo} />
          <main ref={main} inert={mapOpen} className="relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
            {!wide && <PhoneLand index={index} view={view} host={land} />}
            {/* Sticky because <main> is the scroll container: "these numbers may be stale" has to hold all the way down. */}
            <div className="sticky top-0 z-10">
              <DemoBanner />
              <OfflineBanner />
            </div>
            <div className="relative lg:min-h-full">
              {wide && <DeskLand key={index} box={boxOf(index, { ...view, wide })} />}
              {/* No z-index here: a sheet opened inside a page has to rise above the trail. */}
              <div
                ref={page}
                className="land-words relative mx-auto w-full max-w-[1680px] touch-pan-y touch-pinch-zoom px-5 pt-28 pb-10 lg:px-(--m) lg:pt-[calc(var(--ts)*0.73+80px)] lg:pb-[72px]"
              >
                {shown !== null && (
                  <div className="absolute inset-x-0 top-0 lg:inset-x-(--m)">
                    <PlaceName name={NAV_ITEMS[index]!.label} index={index} view={view} wide={wide} />
                  </div>
                )}
                {/* Every page is a lazy chunk; this one boundary sits inside the layout, so the trail stays while one loads. */}
                <div className={waiting ? "hidden" : "contents"}>
                  <Suspense fallback={<Spinner label="Loading" />}>
                    <Outlet />
                  </Suspense>
                </div>
                {waiting && <Spinner label="Loading" />}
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
