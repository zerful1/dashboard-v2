import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import { insightsApi } from "@/api/insights";

export function useWeeklyReview(week: string, { enabled = true }: { enabled?: boolean } = {}) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["insightsReview", user?.id ?? "anon", week],
    queryFn: () => insightsApi.review(week),
    enabled: !!user && enabled,
  });
}

export function useRecords() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["insightsRecords", user?.id ?? "anon"],
    queryFn: insightsApi.records,
    enabled: !!user,
  });
}
