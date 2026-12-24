import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import { gymApi } from "@/api/gym";

/** The most recently logged day type, for the rest-day fallback in useGymDay; null when nothing is logged. */
export function useLastLogged() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["lastLoggedDay", user?.id ?? "anon"],
    queryFn: async () => (await gymApi.getSessions({ limit: 1 }))[0]?.day_type ?? null,
    enabled: !!user,
    staleTime: 5 * 60 * 1000,
  });
}
