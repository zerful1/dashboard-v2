import { ChevronDown, Search } from "lucide-react";
import { setCell, type LiftProgress, type LiftStatus } from "@dashboard/shared";
import { Input } from "@/components/ui/Input";
import { Problem } from "@/components/ui/Problem";
import { Spinner } from "@/components/ui/Spinner";
import { LiftSlope } from "@/features/weight/WeightChart";
import { useLiftProgress } from "@/hooks/useLiftStats";
import { useRetryFailed } from "@/hooks/useRetryFailed";
import { useSaid } from "@/hooks/useSaid";
import { useSplit } from "@/hooks/useSplit";
import { dayMonth } from "@/lib/dates";
import { cn } from "@/lib/cn";
import { foundOf } from "@/lib/number";
import { DayFilters } from "../DayFilters";
import { BadgeText } from "./BadgeText";
import { liftBadge, TONE } from "./liftBadge";

const GROUPS: { label: string; statuses: LiftStatus[] }[] = [
  { label: "Moving", statuses: ["moving"] },
  // Too short a time to say. Counted as moving, they made it more lifts than Weight says are climbing.
  { label: "New", statuses: ["new"] },
  { label: "Stalled", statuses: ["stalled"] },
  { label: "Going back", statuses: ["back"] },
];

/** The lift at the top of the list, Not lately last. */
export function firstListed(lifts: LiftProgress[] | undefined): string | null {
  const grouped = GROUPS.flatMap((g) => lifts?.filter((l) => g.statuses.includes(l.status)) ?? []);
  return (grouped[0] ?? lifts?.[0])?.name ?? null;
}

function LiftRow({ lift, today, current, onOpen }: { lift: LiftProgress; today: string; current: string | null; onOpen: (name: string) => void }) {
  // Its group's name is "New" already.
  const badge = lift.status === "new" ? null : liftBadge(lift);
  return (
    <button
      type="button"
      onClick={() => onOpen(lift.name)}
      aria-current={current === lift.name || undefined}
      className="group flex min-h-[66px] w-full flex-wrap items-center gap-x-3.5 py-1.5 text-left aria-current:bg-raised aria-current:no-halo lg:-mx-3 lg:w-[calc(100%+24px)] lg:px-3"
    >
      <LiftSlope status={lift.status} change={lift.change} />
      <span className="min-w-0 flex-[1_1_7rem]">
        <span className="line-clamp-2 large-text:line-clamp-none text-base leading-[1.18] font-bold font-stretch-[106%] underline-offset-4 [overflow-wrap:anywhere] group-hover:lg:underline">
          {lift.name}
        </span>
        <span className="lbl tnum mt-[3px] block">
          {lift.status === "old" || !lift.best
            ? `Last ${dayMonth(lift.lastDate, today).replaceAll(" ", "\u00a0")}`
            : `Best ${setCell(lift.best)}, ${dayMonth(lift.best.date, today).replaceAll(" ", "\u00a0")}`}
        </span>
      </span>{" "}
      {badge && (
        <span className={cn("tnum ml-auto shrink-0 whitespace-nowrap font-[450] font-stretch-75%", badge.tone === "muted" ? "text-[1.0625rem]" : "text-xl", TONE[badge.tone])}>
          <BadgeText text={badge.text} />
        </span>
      )}
    </button>
  );
}

/** A group's name and how many lifts it holds. */
function GroupName({ label, count }: { label: string; count: number }) {
  return (
    <>
      <span className="place text-[1.1875rem]">{label}</span> <span className="figure text-[1.4375rem] text-muted">{count}</span>
    </>
  );
}

function SearchLine({ value, onChange, found }: { value: string; onChange: (s: string) => void; found: number }) {
  useSaid(value.trim() ? foundOf(found, "lift") : "");
  return (
    <div className="relative">
      <Search size={18} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-0 -translate-y-1/2 text-muted" />
      <Input aria-label="Search lifts" placeholder="Search lifts" autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} className="pl-[30px] text-lg font-normal placeholder:text-muted" />
    </div>
  );
}

/** Every lift by trend, with search and a filter by training day; lifts not trained lately fold away. */
export function LiftsOverview({ today, search, onSearch, day, onDay, unfolded, onUnfold, current, onOpen }: {
  today: string;
  search: string;
  onSearch: (s: string) => void;
  /** The training day filtered to; null shows every lift. */
  day: string | null;
  onDay: (day: string | null) => void;
  unfolded: boolean;
  onUnfold: (open: boolean) => void;
  /** The lift shown beside the list, on a desktop. */
  current: string | null;
  onOpen: (name: string) => void;
}) {
  const { lifts, isPending } = useLiftProgress(today);
  const { split, isPending: splitPending, failed: splitFailed } = useSplit();
  const retry = useRetryFailed();

  // A conclusion: nothing until it has loaded (CLAUDE.md, isPending).
  if (isPending) return <Spinner label="Loading your lifts" />;
  if (!lifts) return <Problem onRetry={retry}>Couldn&apos;t load your lifts</Problem>;
  if (lifts.length === 0) return <p className="py-6 text-muted">Log some sets and your lifts will show here.</p>;

  // The split only offers the names; which lifts a day has comes from the names stored with the sessions.
  const labels = splitPending || splitFailed ? [] : [...new Set(split.days.map((d) => d.label))];
  const days = labels.filter((label) => lifts.some((l) => l.days.includes(label)));
  // A day whose word has gone filters nothing: there would be no way to see why, or to clear it.
  const on = day !== null && days.includes(day) ? day : null;
  const inDay = on === null ? lifts : lifts.filter((l) => l.days.includes(on));

  const q = search.trim().toLowerCase();
  const shown = q ? inDay.filter((l) => l.name.toLowerCase().includes(q)) : inDay;
  const old = shown.filter((l) => l.status === "old");
  const open = unfolded || q.length > 0;
  const rows = (list: LiftProgress[]) =>
    list.map((l) => <LiftRow key={l.name} lift={l} today={today} current={current} onOpen={onOpen} />);

  return (
    <div className="min-w-0">
      <SearchLine value={search} onChange={onSearch} found={shown.length} />
      {days.length > 0 && (
        <div className="mt-2">
          <DayFilters names={days} value={on} onChange={onDay} />
        </div>
      )}
      {GROUPS.map((g) => {
        const list = shown.filter((l) => g.statuses.includes(l.status));
        if (list.length === 0) return null;
        return (
          <section key={g.label} aria-label={g.label} className="mt-3.5">
            <h2 className="flex min-h-11 items-baseline gap-1 pt-3">
              <GroupName label={g.label} count={list.length} />
            </h2>
            {rows(list)}
          </section>
        );
      })}
      {old.length > 0 && (
        <section aria-label="Not lately" className="mt-3.5">
          <h2>
            <button type="button" aria-expanded={open} onClick={() => onUnfold(!unfolded)} className="flex min-h-11 w-full items-baseline gap-1 pt-3 text-left">
              <GroupName label="Not lately" count={old.length} />
              <ChevronDown size={18} aria-hidden="true" className={cn("ml-auto self-center text-muted transition-transform", open && "rotate-180")} />
            </button>
          </h2>
          {open && rows(old)}
        </section>
      )}
      {q && shown.length === 0 && <p className="py-6 text-muted">No {on ? `${on} lifts` : "lifts"} match “{search.trim()}”.</p>}
    </div>
  );
}
