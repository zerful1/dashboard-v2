import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { accountApi, type ProfilePatch } from "@/api/account";
import { useAuth } from "@/auth/AuthProvider";

const profileQueryOptions = (userId: string | undefined) =>
  queryOptions({ queryKey: ["profile", userId ?? "anon"], queryFn: accountApi.profile, enabled: !!userId });

/** The account's profile, and the one way to change it. Each screen says for itself what failed. */
export function useProfile() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const options = profileQueryOptions(user?.id);
  const query = useQuery(options);
  /** The answer is the whole profile, so nothing has to be asked for again. */
  const save = async (patch: ProfilePatch) => {
    const saved = await accountApi.saveProfile(patch);
    qc.setQueryData(options.queryKey, saved);
  };
  return { query, save };
}
