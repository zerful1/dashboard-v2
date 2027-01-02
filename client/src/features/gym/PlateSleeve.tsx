import type { CSSProperties } from "react";
import { useShort, useWide } from "@/hooks/useWide";
import { cn } from "@/lib/cn";

export interface PlateSleeveProps {
  /** Plates that stay on, heaviest first, kg. Drawn solid. */
  inner: number[];
  /** Plates that come on and off between lifters, heaviest first, kg. Drawn dashed. */
  outer?: number[];
  /** One of two, which have to share the window's height on a desktop. */
  paired?: boolean;
}

/** Height and thickness of each size before scaling: to scale, the three lightest would come out alike. */
const PLATE_PX: Record<number, [number, number]> = {
  1.25: [28, 12], 2.5: [40, 13], 5: [52, 16], 10: [64, 20], 15: [76, 24], 20: [88, 27], 25: [100, 30],
};

/** "15 kg", "10 kg and 2.5 kg", "25 kg, 20 kg and 10 kg". */
function kgList(kgs: number[]): string {
  const parts = kgs.map((kg) => `${kg} kg`);
  if (parts.length <= 1) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

function sleeveLabel(inner: number[], outer: number[]): string {
  if (inner.length === 0 && outer.length === 0) return "No plates";
  if (outer.length === 0) return `Each side: ${kgList(inner)}`;
  if (inner.length === 0) return `Each side: ${kgList(outer)}, on and off`;
  const stay = inner.length === 1 ? "stays on" : "stay on";
  const move = outer.length === 1 ? "comes on and off" : "come on and off";
  return `Each side: ${kgList(inner)} ${stay}; ${kgList(outer)} ${move}`;
}

/** The end of the machine's sleeve, holding the plates on. Decoration only. */
function Collar({ k }: { k: number }) {
  return (
    <svg width={29 * k} height={60 * k} viewBox="0 0 29 60" aria-hidden="true" className="relative mr-1 shrink-0 text-muted">
      <rect x=".5" y=".5" width="21" height="59" className="fill-bg" stroke="currentColor" />
      {[4, 9, 14, 19].map((x) => (
        <path key={x} d={`M${x} 3V57`} className="stroke-dim" />
      ))}
      <rect x="22" y="18" width="6.5" height="24" className="fill-bg" stroke="currentColor" />
    </svg>
  );
}

export function PlateSleeve({ inner, outer = [], paired = false }: PlateSleeveProps) {
  const short = useShort();
  const k = useWide() ? (paired ? (short ? 1.1 : 1.5) : 1.9) : 1.32;
  const plates = [
    ...inner.map((kg) => ({ kg, moves: false })),
    ...outer.map((kg) => ({ kg, moves: true })),
  ];
  return (
    <div
      role="img"
      aria-label={sleeveLabel(inner, outer)}
      // As tall as the largest plate and the numbers over it, or on a desktop the whole answer moves with every plate.
      style={{ "--sleeve": `${PLATE_PX[25]![0] * k + 48}px` } as CSSProperties}
      className="relative flex max-w-full items-center gap-1 overflow-x-auto overscroll-x-contain lg:min-h-(--sleeve)"
    >
      <div aria-hidden="true" style={{ height: 9 * k }} className="absolute inset-x-0 top-1/2 -translate-y-1/2 border-y border-dim" />
      <Collar k={k} />
      {plates.map(({ kg, moves }, i) => {
        const [tall, thick] = PLATE_PX[kg]!;
        return (
          // Never narrower than its number, so the numbers can't run into each other; the plate gives way first.
          <div key={i} aria-hidden="true" data-moves={String(moves)} style={{ flex: `0 1 ${thick * k}px` }} className="relative flex min-w-min flex-col items-center">
            <span className="h-6 text-sm font-medium font-stretch-75% text-text tabular-nums lg:text-[17px]">{String(kg)}</span>
            <div
              data-plate
              style={{ height: tall * k, maxWidth: thick * k }}
              className={cn("relative w-full border-[1.6px] bg-bg", moves ? "border-dashed border-text" : "border-text")}
            >
              {!moves && (
                <>
                  <i className="absolute inset-y-[5px] left-[28%] w-px bg-muted" />
                  <i className="absolute inset-y-[5px] left-[52%] w-px bg-dim" />
                  <i className="absolute inset-y-[5px] left-[76%] w-px bg-edge" />
                </>
              )}
            </div>
            <span className="h-6" />
          </div>
        );
      })}
    </div>
  );
}
