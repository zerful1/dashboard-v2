import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import { gymApi } from "@/api/gym";

/** What to do on `date`, from the sessions before it: the sets of the day itself would change the advice as they are logged. */
export function useCoaching(exerciseName: string | null, date: string) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["coaching", user?.id ?? "anon", exerciseName, date],
    queryFn: () => gymApi.coaching(exerciseName!, date),
    enabled: !!user && !!exerciseName,
  });
}
