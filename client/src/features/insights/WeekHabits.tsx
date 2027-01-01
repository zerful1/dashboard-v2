import type { WeeklyReview } from "@dashboard/shared";
import { ScaleBar } from "@/components/ui/ScaleBar";

/** The days each habit was kept in the week shown. */
export function WeekHabits({ habits }: { habits: WeeklyReview["habits"] }) {
  return (
    <section aria-label="Habits">
      <h2 className="place text-[1.1875rem]">Habits</h2>
      <ul className="mt-1.5">
        {habits.map((h) => (
          // In large text the name has a line of its own.
          <li key={h.id} className="flex min-h-[42px] items-center gap-3 py-1 large-text:flex-wrap large-text:justify-end large-text:gap-y-1">
            <span className="min-w-0 flex-1 leading-tight [overflow-wrap:anywhere] large-text:flex-[1_0_100%]">
              {h.emoji && <span className="mr-1.5">{h.emoji}</span>}
              {h.name}
            </span>
            {/* A habit done more than asked is not over anything, so no amber. */}
            <div className="w-[clamp(72px,26vw,112px)]">
              <ScaleBar value={h.done} target={h.target} over={false} unit={1} label={`${h.done} of ${h.target}`} />
            </div>
            <span aria-hidden className="figure min-w-11 text-right text-[1.375rem] font-normal">{`${h.done}/${h.target}`}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
