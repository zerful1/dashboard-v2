import { api } from "@/lib/api";
import type { BodyWeightEntry } from "@dashboard/shared";

export interface WeightInput {
  date: string; // YYYY-MM-DD, resolved by the client
  weight_kg: number;
  notes?: string | null;
}

/** The only module that names the /api/weight paths. */
export const weightApi = {
  list: () => api<BodyWeightEntry[]>("/api/weight"),
  save: (input: WeightInput) =>
    api<BodyWeightEntry>("/api/weight", { method: "POST", body: JSON.stringify(input) }),
  /** Refused (409) when the day has a new weigh-in. */
  undoRemove: ({ date, weight_kg, notes, created_at }: BodyWeightEntry) =>
    api<BodyWeightEntry>("/api/weight/undo-delete", {
      method: "POST",
      body: JSON.stringify({ date, weight_kg, notes, created_at }),
    }),
  remove: (id: string) => api<void>(`/api/weight/${id}`, { method: "DELETE" }),
};
