import { Suspense, useCallback, useLayoutEffect, useRef, useState } from "react";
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
  const index = placeIndex(pathname);
  const at = hasPlace(pathname) ? pathname : null;
  const go = useCallback((i: number) => void navigate(NAV_ITEMS[i]!.to), [navigate]);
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
    // Readable well before it has stopped moving.
    page.current?.animate?.([{ transform: start, opacity: 0 }, { opacity: 1, offset: 0.5 }, { transform: "none", opacity: 1 }], wide ? { ...SLIDE, duration: 200 } : SLIDE);
  }, [index, safe, view.w, wide]);

  return (
    <LandProvider>
      <PageFigures wanted={wide || mapOpen}>
        {/* The header's `lg:block` must exactly complement the trail's and the map's `lg:hidden` (navBreakpoints.test). */}
        <div className="flex h-dvh flex-col bg-bg">
          <TrailHeader at={at} mapOpen={mapOpen} onMap={onMap} onGo={closeMap} />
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
                {at !== null && (
                  <div className="absolute inset-x-0 top-0 lg:inset-x-(--m)">
                    <PlaceName name={NAV_ITEMS[index]!.label} index={index} view={view} wide={wide} />
                  </div>
                )}
                {/* Every page is a lazy chunk; this one boundary sits inside the layout, so the trail stays while one loads. */}
                <Suspense fallback={<Spinner label="Loading" />}>
                  <Outlet />
                </Suspense>
              </div>
            </div>
          </main>
          <Trail mapOpen={mapOpen} onMap={onMap} onGo={closeMap} at={at} />
          {mapOpen && <MapLayer index={index} view={view} wide={wide} day={day} onDay={setDay} onClose={closeMap} />}
        </div>
      </PageFigures>
    </LandProvider>
  );
}
