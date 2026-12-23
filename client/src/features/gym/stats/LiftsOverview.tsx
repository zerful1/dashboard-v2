import { ChevronDown } from "lucide-react";
import { setCell, type LiftProgress, type LiftStatus } from "@dashboard/shared";
import { Input } from "@/components/ui/Input";
import { List } from "@/components/ui/List";
import { Spinner } from "@/components/ui/Spinner";
import { useLiftProgress } from "@/hooks/useLiftStats";
import { useSplit } from "@/hooks/useSplit";
import { shortDate } from "@/lib/dates";
import { cn } from "@/lib/cn";
import { filterChip } from "../filterChip";
import { liftBadge, TONE } from "./liftBadge";

const GROUPS: { label: string; statuses: LiftStatus[] }[] = [
  { label: "Moving", statuses: ["moving", "new"] },
  { label: "Stalled", statuses: ["stalled"] },
  { label: "Going back", statuses: ["back"] },
];

function LiftRow({ lift, today, onOpen }: { lift: LiftProgress; today: string; onOpen: (name: string) => void }) {
  const badge = liftBadge(lift);
  return (
    <button type="button" onClick={() => onOpen(lift.name)} className="flex w-full items-center gap-3 py-2.5 text-left hover:bg-accent/5">
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm">{lift.name}</span>
        <span className="tnum block text-xs text-muted">
          {lift.status === "old" || !lift.best
            ? `Last ${shortDate(lift.lastDate, today)}`
            : `Best ${setCell(lift.best)} · ${shortDate(lift.best.date, today)}`}
        </span>
      </span>
      {badge && <span className={cn("tnum shrink-0 text-xs", TONE[badge.tone])}>{badge.text}</span>}
    </button>
  );
}

/** Every lift by trend, with search and a filter by training day; lifts not trained lately fold away. */
export function LiftsOverview({ today, search, onSearch, day, onDay, unfolded, onUnfold, onOpen }: {
  today: string;
  search: string;
  onSearch: (s: string) => void;
  /** The training day filtered to; null shows every lift. */
  day: string | null;
  onDay: (day: string | null) => void;
  /** Kept by the tab, so Back from a lift finds Not lately as it was left. */
  unfolded: boolean;
  onUnfold: (open: boolean) => void;
  onOpen: (name: string) => void;
}) {
  const { lifts, isPending } = useLiftProgress(today);
  const { split, isPending: splitPending, failed: splitFailed } = useSplit();

  // A conclusion: nothing until it has loaded (CLAUDE.md, isPending).
  if (isPending) return <Spinner label="Loading your lifts" />;
  if (!lifts) return <p className="py-6 text-center text-sm text-muted">Couldn't load your lifts.</p>;
  if (lifts.length === 0) return <p className="py-6 text-center text-sm text-muted">Log some sets and your lifts will show here.</p>;

  // The split only offers the names; which lifts a day has comes from the names stored with the sessions.
  const labels = splitPending || splitFailed ? [] : [...new Set(split.days.map((d) => d.label))];
  const chips = labels.filter((label) => lifts.some((l) => l.days.includes(label)));
  // A day whose chip has gone filters nothing: there would be no way to see why, or to clear it.
  const on = day !== null && chips.includes(day) ? day : null;
  const inDay = on === null ? lifts : lifts.filter((l) => l.days.includes(on));

  const q = search.trim().toLowerCase();
  const shown = q ? inDay.filter((l) => l.name.toLowerCase().includes(q)) : inDay;
  const old = shown.filter((l) => l.status === "old");
  const open = unfolded || q.length > 0;

  return (
    <div className="space-y-4">
      <Input aria-label="Search lifts" placeholder="Search lifts" value={search} onChange={(e) => onSearch(e.target.value)} />
      {chips.length > 0 && (
        <div role="group" aria-label="Training day" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
          {[null, ...chips].map((name) => (
            <button key={name ?? ""} type="button" aria-pressed={on === name} onClick={() => onDay(name)} className={filterChip(on === name)}>
              {name ?? "All"}
            </button>
          ))}
        </div>
      )}
      {GROUPS.map((g) => {
        const rows = shown.filter((l) => g.statuses.includes(l.status));
        if (rows.length === 0) return null;
        return (
          <section key={g.label} aria-label={g.label}>
            <div className="lbl pb-2">
              {g.label} · {rows.length}
            </div>
            <List>
              {rows.map((l) => (
                <LiftRow key={l.name} lift={l} today={today} onOpen={onOpen} />
              ))}
            </List>
          </section>
        );
      })}
      {old.length > 0 && (
        <section aria-label="Not lately">
          <button
            type="button"
            aria-expanded={open}
            onClick={() => onUnfold(!unfolded)}
            className="flex w-full items-center justify-between py-2"
          >
            <span className="lbl">Not lately · {old.length}</span>
            <ChevronDown size={14} aria-hidden="true" className={cn("text-muted transition-transform", open && "rotate-180")} />
          </button>
          {open && (
            <List>
              {old.map((l) => (
                <LiftRow key={l.name} lift={l} today={today} onOpen={onOpen} />
              ))}
            </List>
          )}
        </section>
      )}
      {q && shown.length === 0 && <p className="text-sm text-muted">No {on ? `${on} lifts` : "lifts"} match “{search.trim()}”.</p>}
    </div>
  );
}
