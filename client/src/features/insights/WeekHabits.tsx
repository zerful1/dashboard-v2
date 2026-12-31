import type { WeeklyReview } from "@dashboard/shared";
import { ScaleBar } from "@/components/ui/ScaleBar";

/** The days each habit was kept in the week shown. */
export function WeekHabits({ habits }: { habits: WeeklyReview["habits"] }) {
  return (
    <section aria-label="Habits">
      <h2 className="place text-[1.1875rem]">Habits</h2>
      <ul className="mt-1.5">
        {habits.map((h) => (
          <li key={h.id} className="grid min-h-[42px] grid-cols-[minmax(0,1fr)_clamp(72px,26vw,112px)_auto] items-center gap-3 py-1">
            <span className="leading-tight [overflow-wrap:anywhere]">
              {h.emoji && <span className="mr-1.5">{h.emoji}</span>}
              {h.name}
            </span>
            {/* A habit done more than asked is not over anything, so no amber. */}
            <ScaleBar value={h.done} target={h.target} over={false} unit={1} label={`${h.done} of ${h.target}`} />
            <span aria-hidden className="figure min-w-11 text-right text-[1.375rem] font-normal">{`${h.done}/${h.target}`}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
