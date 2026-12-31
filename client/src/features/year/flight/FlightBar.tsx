import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import type { Readout } from "./useReadout";

export const HALO = "[-webkit-text-stroke:6px_var(--color-bg)] [paint-order:stroke_fill]";

/** The bar at the foot: the date and what the figure is, and the buttons. */
export function FlightBar({ readout: { bar, date, said, there }, flying, landing, onPress, onLand }: {
  readout: Readout;
  flying: boolean;
  landing: boolean;
  onPress: () => void;
  /** Asks for the map back, where nothing else on the screen does. */
  onLand?: () => void;
}) {
  return (
    <div ref={bar} className={cn("pointer-events-none absolute right-[max(1.25rem,env(safe-area-inset-right))] bottom-3 left-[max(1.25rem,env(safe-area-inset-left))] flex flex-wrap items-end gap-x-4 transition-opacity duration-200 lg:inset-x-(--m) lg:bottom-7", HALO, landing && "opacity-0")}>
      {/* Large text sends the buttons to a line of their own. */}
      <div className="min-w-0 flex-1 basis-40">
        <h2 ref={date} className="place text-2xl leading-tight lg:text-[40px]" />
        <p ref={said} className="text-sm lg:text-base" />
      </div>
      <div className="pointer-events-auto ml-auto flex shrink-0 gap-8">
        {onLand && (
          <Button variant="ghost" onClick={onLand}>
            Back to the map
          </Button>
        )}
        <Button variant="ghost" onClick={onPress}>
          {flying ? "Pause" : there ? "Fly again" : "Fly on"}
        </Button>
      </div>
    </div>
  );
}
