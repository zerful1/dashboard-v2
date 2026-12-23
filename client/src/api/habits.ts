import { api } from "@/lib/api";
import type { Habit, HabitMonth, HabitSummary } from "@dashboard/shared";

export interface HabitPatch {
  name?: string;
  emoji?: string | null;
  per_week?: number | null;
}

const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });

/** The only module that names the /api/habits paths. */
export const habitsApi = {
  list: (today: string) => api<HabitSummary[]>(`/api/habits?today=${today}`),
  month: (id: string, month: string, today: string) =>
    api<HabitMonth>(`/api/habits/${id}/days?month=${month}&today=${today}`),
  add: (habit: Required<HabitPatch>) => api<Habit>("/api/habits", json("POST", habit)),
  update: (id: string, patch: HabitPatch) =>
    api<Habit>(`/api/habits/${id}`, json("PATCH", patch)),
  remove: (id: string) => api<void>(`/api/habits/${id}`, { method: "DELETE" }),
  reorder: (ids: string[]) => api<void>("/api/habits/reorder", json("POST", { ids })),
  // PUT marks, DELETE clears; repeating either is harmless.
  setDone: (id: string, date: string, done: boolean) =>
    api<void>(`/api/habits/${id}/days/${date}`, { method: done ? "PUT" : "DELETE" }),
};
