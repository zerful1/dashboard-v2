import { api, json } from "@/lib/api";
import type { TimeOff } from "@dashboard/shared";

export interface TimeOffInput {
  start_date: string;
  end_date: string;
  reason: string | null;
}

/** The only module that names the /api/time-off paths. */
export const timeOffApi = {
  list: () => api<TimeOff[]>("/api/time-off"),
  add: (o: TimeOffInput) => api<TimeOff>("/api/time-off", json("POST", o)),
  update: (id: string, o: TimeOffInput) => api<TimeOff>(`/api/time-off/${id}`, json("PUT", o)),
  remove: (id: string) => api<void>(`/api/time-off/${id}`, { method: "DELETE" }),
};
