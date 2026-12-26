import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { YearDays } from "@dashboard/shared";
import { useAuth } from "@/auth/AuthProvider";
import { yearStart } from "@/features/year/yearMap";
import { api } from "@/lib/api";
import { newestCached } from "@/lib/newestCached";

/** What was logged on each day of the map diary. Not `asked`, it gives only what is saved. */
export function useYearDays(today: string, asked = true) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id ?? "anon";
  const from = yearStart(today);
  return useQuery({
    queryKey: ["yearDays", userId, from, today],
    queryFn: () => api<YearDays>(`/api/year?from=${from}&to=${today}`),
    enabled: !!user && asked,
    // Keyed by today: offline on a new day, yesterday's answer stands in.
    placeholderData: () => newestCached<YearDays>(qc, ["yearDays", userId]),
  });
}
