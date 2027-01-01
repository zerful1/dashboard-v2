import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { YearDays } from "@dashboard/shared";
import { insightsApi } from "@/api/insights";
import { useAuth } from "@/auth/AuthProvider";
import { yearStart } from "@/features/year/yearMap";
import { newestCached } from "@/lib/newestCached";

/** What was logged on each day of the map diary. Not `asked`, it gives only what is saved. */
export function useYearDays(today: string, asked = true) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id ?? "anon";
  const from = yearStart(today);
  return useQuery({
    queryKey: ["yearDays", userId, from, today],
    queryFn: () => insightsApi.year(from, today),
    enabled: !!user && asked,
    // Keyed by today: offline on a new day, yesterday's answer stands in.
    placeholderData: () => newestCached<YearDays>(qc, ["yearDays", userId]),
  });
}
