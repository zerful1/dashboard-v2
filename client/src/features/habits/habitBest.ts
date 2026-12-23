import type { HabitMonth, HabitSummary } from "@dashboard/shared";

/**
 * The best streak, or 0 while it isn't known. At least the current one: a tick just made is in the streak before the
 * refetch brings the best. Unknown while it still counts the way the habit did before an edit: 30 days are not 30 weeks.
 */
export const habitBest = (habit: HabitSummary, month: HabitMonth | undefined): number =>
  month && month.per_week === habit.per_week ? Math.max(month.best, habit.streak) : 0;
