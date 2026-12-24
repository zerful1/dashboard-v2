import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Worked } from "@dashboard/shared";
import { useAuth } from "@/auth/AuthProvider";
import { gymApi } from "@/api/gym";

const musclesQueryOptions = (userId: string | undefined) =>
  queryOptions({
    queryKey: ["exerciseMuscles", userId ?? "anon"],
    queryFn: gymApi.listMuscles,
    enabled: !!userId,
    // The map and the line on a lift each say so themselves when it fails.
    meta: { errorToast: false },
  });

/** The user's own muscle choices, in one query, so each is there offline once any has been read. */
export function useExerciseMuscles() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const options = musclesQueryOptions(user?.id);
  const { data, isLoading } = useQuery(options);
  // Not optimistic: a choice shows as saved only once the server has it.
  const save = useMutation({
    mutationFn: gymApi.saveMuscles,
    onSuccess: (_d, { exercise_name, works }: { exercise_name: string; works: Worked | null }) =>
      qc.setQueryData(options.queryKey, (list) => list && [...list.filter((m) => m.exercise_name !== exercise_name), ...(works ? [{ exercise_name, ...works }] : [])]),
    onSettled: () => void qc.invalidateQueries({ queryKey: ["exerciseMuscles"] }),
  });
  return { own: data, isLoading, save };
}
