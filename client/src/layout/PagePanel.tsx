import { Activity, Suspense, memo, use, useDeferredValue, useLayoutEffect, useMemo, useRef, type ComponentType } from "react";
import { NavigationType, UNSAFE_LocationContext as LocationContext, type Location } from "react-router-dom";
import { Decor } from "@/components/ui/Decor";
import { Problem } from "@/components/ui/Problem";
import { Spinner } from "@/components/ui/Spinner";
import type { Viewport } from "@/hooks/useViewport";
import { DeskLand } from "@/land/DeskLand";
import { PhoneLand } from "@/land/PhoneLand";
import { PlaceName } from "@/land/PlaceName";
import { boxOf } from "@/land/places";
import { NAV_ITEMS } from "./navItems";

/** What the router tells a page about its address. */
export interface Address {
  location: Location;
  navigationType: NavigationType;
}

const NEVER = new Promise<never>(() => {});
/** A fallback that waits as well, so React keeps the last page up until this one's code is here instead of showing it empty. */
const KeepLastPage = () => use(NEVER);

/**
 * One page on the strip: its land, its name, and its content in a scroller of its own.
 * A page beside the open one is there already, so a swipe brings it in with nothing left to build.
 */
export const PagePanel = memo(function PagePanel({ index, near, open, address, visit, held, view, wide, named = true, Page }: {
  index: number;
  /** Laid out and up to date. Otherwise it is built but put aside, and asks the server for nothing. */
  near: boolean;
  open: boolean;
  /** The router's address, for the open page alone. Any other sees its own plain address, never what a link sent elsewhere. */
  address: Address | null;
  /** A new number builds the page afresh. */
  visit: number;
  /** Not shown at all until its content is ready. */
  held: boolean;
  view: Viewport;
  wide: boolean;
  /** False for an address with no place on the map (a 404). */
  named?: boolean;
  Page: ComponentType;
}) {
  const { to, label } = NAV_ITEMS[index]!;
  const at = useMemo<Address>(
    () => address ?? { location: { pathname: to, search: "", hash: "", state: null, key: "default" }, navigationType: NavigationType.Pop },
    [address, to],
  );
  // Unless held, the name and the land come first and the content just after, so a tap never waits for a page to be built.
  const filled = useDeferredValue(true, held);
  const content = useMemo(() => <Page />, [Page]);
  const scroller = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0;
  }, [visit]);

  return (
    <Activity mode={near ? "visible" : "hidden"}>
      {/* No transform and no z-index at rest: a sheet opened inside a page is fixed to the screen and rises above the trail. */}
      <div data-panel={to} inert={!open} className="absolute inset-0">
        {/* High contrast has no halo round words, so its lines would run through them. */}
        {!wide && (
          <div className="contents forced-colors:hidden">
            <PhoneLand index={index} view={view} />
          </div>
        )}
        <div ref={scroller} className="relative h-full overflow-x-hidden overflow-y-auto">
          <div className="relative lg:min-h-full">
            {wide && <DeskLand box={boxOf(index, { ...view, wide })} />}
            <div
              data-page
              // The name on the land is a drawing. This says it when the focus comes here from another page.
              role={named ? "group" : undefined}
              aria-label={named ? label : undefined}
              className="land-words relative mx-auto w-full max-w-[1680px] px-side pt-28 pb-10 sideways:pt-18 lg:px-(--m) lg:pt-(--top) lg:pb-(--end)"
            >
              {named && (
                <div className="absolute inset-x-0 top-0 sideways:left-[max(0px,env(safe-area-inset-left)-1.25rem)] lg:inset-x-(--m)">
                  <PlaceName name={label} index={index} view={view} wide={wide} />
                </div>
              )}
              {/* Every page is a lazy chunk; this boundary sits inside the layout, so the trail stays while one loads. */}
              <LocationContext.Provider value={at}>
                {/* A page fails alone: one built ahead with no signal must not take the open one down. Its code, once refused, is refused until a reload. */}
                <Decor key={visit} instead={<Problem onRetry={() => window.location.reload()}>This page failed to load.</Problem>}>
                  <Suspense fallback={held ? <KeepLastPage /> : <Spinner label="Loading" />}>
                    {filled ? content : <Spinner label="Loading" />}
                  </Suspense>
                </Decor>
              </LocationContext.Provider>
            </div>
          </div>
        </div>
      </div>
    </Activity>
  );
});
