import { useState } from "react";
import { useToday } from "@/hooks/useToday";
import { useWide } from "@/hooks/useWide";
import { useLiftProgress } from "@/hooks/useLiftStats";
import { Sheet } from "@/components/ui/Sheet";
import { firstListed, LiftsOverview } from "./stats/LiftsOverview";
import { LiftDetailView } from "./stats/LiftDetailView";

/** Gym's Stats: every lift by trend, and one in detail, in a sheet on a phone and beside the list on a desktop. */
export function StatsTab({ initialLift = null }: { /** Opened on arrival, as Insights' links ask. */ initialLift?: string | null }) {
  const today = useToday();
  const wide = useWide();
  const [selected, setSelected] = useState<string | null>(initialLift);
  const [search, setSearch] = useState("");
  const [day, setDay] = useState<string | null>(null);
  const [unfolded, setUnfolded] = useState(false);
  const { lifts } = useLiftProgress(today);
  // A desktop always shows one: the first listed until another is chosen.
  const shown = wide ? (selected ?? firstListed(lifts)) : selected;

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start lg:gap-x-[clamp(48px,6vw,110px)]">
      <LiftsOverview
        today={today}
        search={search}
        onSearch={setSearch}
        day={day}
        onDay={setDay}
        unfolded={unfolded}
        onUnfold={setUnfolded}
        current={wide ? shown : null}
        onOpen={setSelected}
      />
      {wide ? (
        shown !== null && (
          // Its own scroll: taller than the window, it would otherwise wait for the whole list to pass.
          <div key={shown} className="sticky top-14 max-h-[calc(100dvh-180px)] overflow-y-auto px-1">
            <h2 className="place pb-6 text-[clamp(34px,3.2vw,52px)] text-balance [overflow-wrap:anywhere]">{shown}</h2>
            <LiftDetailView name={shown} today={today} />
          </div>
        )
      ) : (
        <Sheet open={shown !== null} onClose={() => setSelected(null)} title={shown ?? ""}>
          {shown !== null && <LiftDetailView key={shown} name={shown} today={today} />}
        </Sheet>
      )}
    </div>
  );
}
