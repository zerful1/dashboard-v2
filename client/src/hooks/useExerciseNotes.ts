import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ExerciseNote } from "@dashboard/shared";
import { useAuth } from "@/auth/AuthProvider";
import { gymApi } from "@/api/gym";

const notesQueryOptions = (userId: string | undefined) =>
  queryOptions({ queryKey: ["exerciseNotes", userId ?? "anon"], queryFn: gymApi.listNotes, enabled: !!userId });

/** Every exercise's machine note, in one query, so each is there offline once any has been read. */
export function useExerciseNotes() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const options = notesQueryOptions(user?.id);
  const { data, isLoading } = useQuery(options);
  // Not optimistic: the field stays open, with what was typed, until it is saved.
  const save = useMutation({
    mutationFn: gymApi.saveNote,
    onSuccess: (_d, saved: ExerciseNote) =>
      qc.setQueryData(options.queryKey, (list) => list && [...list.filter((n) => n.exercise_name !== saved.exercise_name), ...(saved.note ? [saved] : [])]),
    onSettled: () => void qc.invalidateQueries({ queryKey: ["exerciseNotes"] }),
  });
  return { notes: data, isLoading, save };
}
