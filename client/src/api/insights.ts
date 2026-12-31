import { api, json } from "@/lib/api";
import { toLocalISO, type Goal, type Projection, type RecordEvent, type WeeklyReview, type YearDays } from "@dashboard/shared";

/** The only module that names the /api/insights, /api/goals and /api/year paths. */
export const insightsApi = {
  review: (week: string) => api<WeeklyReview>(`/api/insights/review?week=${week}`),
  records: () => api<RecordEvent[]>("/api/insights/records"),
  year: (from: string, to: string) => api<YearDays>(`/api/year?from=${from}&to=${to}`),
  goals: () => api<Goal[]>("/api/goals"),
  setWeightGoal: (target_kg: number) => api<Goal>("/api/goals/weight", json("PUT", { target_kg, today: toLocalISO() })),
  addLiftGoal: (exercise_name: string, target_kg: number) =>
    api<Goal>("/api/goals/lifts", json("POST", { exercise_name, target_kg, today: toLocalISO() })),
  undoRemoveGoal: ({ kind, exercise_name, target_kg, start_kg, created_at }: Goal) =>
    api<Goal>("/api/goals/undo-delete", json("POST", { kind, exercise_name, target_kg, start_kg, created_at })),
  removeGoal: (id: string) => api<void>(`/api/goals/${id}`, { method: "DELETE" }),
  projections: (today: string) => api<Projection[]>(`/api/insights/projections?today=${today}`),
};
