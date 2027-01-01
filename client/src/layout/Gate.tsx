import type { ReactNode } from "react";
import { Decor } from "@/components/ui/Decor";
import { useRem } from "@/hooks/useRem";
import { useViewport } from "@/hooks/useViewport";
import { useWide } from "@/hooks/useWide";
import { CutTitle } from "@/land/CutTitle";
import { DeskLand } from "@/land/DeskLand";
import { StandInLand } from "@/land/LandProvider";
import { GATE_BOX } from "@/land/places";
import { pageEdge } from "./edge";

/** The land round every page outside the app. Nobody is signed in, so it is a fixed piece of country, never anyone's weigh-ins. */
export function Gate({ children }: { children: ReactNode }) {
  return (
    <StandInLand>
      {/* clip, not hidden: nothing may reach past a phone's edge, and the page still scrolls as a whole. */}
      <main className="land-words relative min-h-dvh overflow-x-clip">
        <Decor>
          <DeskLand box={GATE_BOX} />
        </Decor>
        {children}
      </main>
    </StandInLand>
  );
}

const SIDE = 440;

/** A name beside (on a phone, above) what there is to say or do. Used by every page outside the app, and by the 404 inside it. */
export function Beside({ rows, children }: { rows: readonly string[]; children: ReactNode }) {
  const view = useViewport();
  const wide = useWide();
  const rem = useRem();
  const gap = Math.min(150, Math.max(60, view.w * 0.08));
  const width = wide ? view.w - 2 * pageEdge(view.w) - gap - SIDE : view.w - 3 * rem;
  return (
    <div className="grid gap-x-[clamp(60px,8vw,150px)] gap-y-[30px] lg:grid-cols-[minmax(0,1fr)_440px] lg:items-center">
      <Decor>
        <CutTitle rows={rows} box={GATE_BOX} width={width} most={wide ? Math.min(210, view.h * 0.24) : 110} />
      </Decor>
      <div className="arrive relative min-w-0 lg:col-start-2">{children}</div>
    </div>
  );
}
