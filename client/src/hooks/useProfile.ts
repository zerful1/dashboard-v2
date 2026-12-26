import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Profile } from "@dashboard/shared";
import { useAuth } from "@/auth/AuthProvider";
import { api } from "@/lib/api";

// Narrower than Partial<Profile> on purpose: a call passing user_id or updated_at should fail here.
export type ProfilePatch = Partial<Pick<Profile, "timezone" | "map_body" | "height_cm" | "birth_year" | "sex" | "activity_level">>;

const profileQueryOptions = (userId: string | undefined) =>
  queryOptions({ queryKey: ["profile", userId ?? "anon"], queryFn: () => api<Profile>("/api/profile"), enabled: !!userId });

/** The account's profile, and the one way to change it. Each screen says for itself what failed. */
export function useProfile() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const options = profileQueryOptions(user?.id);
  const query = useQuery(options);
  /** The answer is the whole profile, so nothing has to be asked for again. */
  const save = async (patch: ProfilePatch) => {
    const saved = await api<Profile>("/api/profile", { method: "PATCH", body: JSON.stringify(patch) });
    qc.setQueryData(options.queryKey, saved);
  };
  return { query, save };
}
