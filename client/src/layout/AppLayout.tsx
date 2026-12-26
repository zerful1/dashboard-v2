import { Suspense, use, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type MouseEvent } from "react";
import { Outlet, UNSAFE_DataRouterContext as DataRouterContext, useLocation, useNavigate, useNavigation, useNavigationType } from "react-router-dom";
import { focusBack } from "@/lib/focusBack";
import { lastFocus } from "@/lib/keepFocus";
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
import { usePanels } from "./usePanels";
import { useStrip } from "./useStrip";
import { useTapped } from "./useTapped";
import { DataAhead } from "./DataAhead";

/** The seven pages come in by address, since the strip keeps the open one's neighbours built too; any other address is an Outlet. */
export function AppLayout({ pages }: { pages?: Record<string, ComponentType> }) {
  const location = useLocation();
  const { pathname } = location;
  const navigationType = useNavigationType();
  const address = useMemo(() => ({ location, navigationType }), [location, navigationType]);
  const navigate = useNavigate();
  const navigation = useNavigation();
  const view = useViewport();
  const wide = useWide();
  const safe = useMotionSafe();
  const [mapOpen, setMapOpen] = useState(false);
  const [day, setDay] = useState<string | null>(null);
  const onMap = () => setMapOpen((o) => !o);
  const closeMap = useCallback(() => setMapOpen(false), []);
  useBackClosesSheet();
  useOpenSheet(mapOpen, closeMap);

  const strip = useRef<HTMLDivElement>(null);
  const here = hasPlace(pathname) ? pathname : null;
  // The menu goes at the tap, and on a phone the page with it. A desktop builds one page at a time, so there the old one
  // stays up until the new one is ready.
  const [at, tap, clearTap] = useTapped(here);
  // Asked of the router itself: it moves before React has drawn the move, and useNavigation doesn't say so.
  const router = use(DataRouterContext)?.router;
  const settled = useCallback(
    () => !router || (router.state.navigation.state === "idle" && router.state.location.pathname === pathname),
    [router, pathname],
  );
  // Back where it began with nothing on its way. Left standing, it would take the next link for a page arriving late.
  useEffect(() => {
    if (at === here && settled()) clearTap();
  }, [at, here, settled, clearTap, location.key, navigation.state]);
  const soon = useDeferredValue(at);
  // A neighbour is laid out already. A page from further along takes a moment to bring out, so the menu goes ahead of it.
  const beside = at !== null && soon !== null && Math.abs(placeIndex(at) - placeIndex(soon)) === 1;
  const shown = wide ? here : beside ? at : soon;
  const placed = pages !== undefined && shown !== null;
  const index = placeIndex(shown ?? pathname);
  /** A swipe over a page lights it in the menu; only the page it stops on goes into the history. */
  const pass = (i: number) => tap(NAV_ITEMS[i]!.to);
  const stop = (i: number) => {
    const { to } = NAV_ITEMS[i]!;
    // Also when it stops where it began, if a page swiped to before is still on its way: this calls that one off.
    if (to !== here || !settled()) void navigate(to, { replace: to === here });
  };
  const onGo = (e: MouseEvent, to: string) => {
    // These open the page in another tab and leave this one where it is.
    if (!(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) tap(to);
    closeMap();
  };
  // A desktop has nothing sliding past to fill a wait, so once a page is up the next one has to be ready to replace it.
  const [up, setUp] = useState(false);
  useEffect(() => setUp(true), []);
  const held = wide && up;
  const { panels, arrived } = usePanels({ index, placed, wide, today: useToday(), location });
  useStrip({ strip, index, going: placeIndex(at ?? pathname), width: view.w, on: !wide && placed, pass, stop, rested: arrived });

  // A desktop has no strip: the new page comes in a little from its own side.
  const was = useRef(index);
  useLayoutEffect(() => {
    const ahead = Math.sign(index - was.current);
    was.current = index;
    if (!ahead) return;
    // A link pressed in a page goes with it, and its focus passes to the page it led to, or Tab would start from the menu.
    const from = lastFocus();
    const page = strip.current?.querySelector<HTMLElement>("[data-panel]:not([inert]) [data-page]");
    if (page && from?.closest("[data-panel]") && !page.contains(from)) focusBack([from, page]);
    if (!wide) return;
    if (safe) {
      strip.current?.querySelector("[data-page]")?.animate?.(
        [{ transform: `translateX(${ahead * 40}px)`, opacity: 0.4 }, { opacity: 1, offset: 0.3 }, { transform: "none", opacity: 1 }],
        { duration: 200, easing: "cubic-bezier(.2,.8,.2,1)" },
      );
    }
    arrived();
  }, [index, safe, wide, arrived]);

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
            {/* A dialog stops it, or a sideways finger on a sheet would move the page behind. */}
            <div
              ref={strip}
              className="relative flex min-h-0 flex-1 snap-x snap-mandatory [scrollbar-width:none] overflow-x-auto overflow-y-hidden overscroll-x-contain has-[[role=dialog]]:overflow-x-hidden lg:overflow-x-hidden [&::-webkit-scrollbar]:hidden"
            >
              <Suspense>
                {placed ? (
                  panels.map(({ built, ...p }) => (
                    <div key={p.index} hidden={wide && !p.open} className="relative w-full shrink-0 snap-start snap-always">
                      {built && (
                        <PagePanel {...p} address={p.open && here === shown ? address : null} held={held} view={view} wide={wide} Page={pages[NAV_ITEMS[p.index]!.to]!} />
                      )}
                    </div>
                  ))
                ) : (
                  <div className="relative w-full shrink-0">
                    <PagePanel index={index} near open address={address} visit={0} held={held} view={view} wide={wide} named={shown !== null} Page={Outlet} />
                  </div>
                )}
              </Suspense>
            </div>
          </main>
          <Trail mapOpen={mapOpen} onMap={onMap} onGo={onGo} at={at} />
          {mapOpen && <MapLayer index={index} view={view} wide={wide} day={day} onDay={setDay} onClose={closeMap} />}
        </div>
      </PageFigures>
    </LandProvider>
  );
}
