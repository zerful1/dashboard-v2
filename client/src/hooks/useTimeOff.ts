import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { TimeOff } from "@dashboard/shared";
import { useAuth } from "@/auth/AuthProvider";
import { timeOffApi, type TimeOffInput } from "@/api/timeOff";
import { offerUndo } from "@/lib/undoToast";

const timeOffQueryOptions = (userId: string | undefined) =>
  queryOptions({
    queryKey: ["timeOff", userId ?? "anon"],
    queryFn: timeOffApi.list,
    enabled: !!userId,
    // It only adjusts other figures, which are right for anyone with none: no toast.
    meta: { errorToast: false },
  });

const NONE: TimeOff[] = [];

/** Days off, and their writes. Not optimistic: the server refuses days that are already off. */
export function useTimeOff() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const options = timeOffQueryOptions(user?.id);
  const query = useQuery(options);
  const keep = (change: (list: TimeOff[]) => TimeOff[]) => qc.setQueryData(options.queryKey, (list) => list && change(list));
  // Streaks and the weekly review are counted by the server.
  const onSettled = () => {
    for (const prefix of ["timeOff", "habits", "habitMonth", "insightsReview"]) void qc.invalidateQueries({ queryKey: [prefix] });
  };
  const save = useMutation({
    mutationFn: ({ id, ...o }: TimeOffInput & { id?: string }) => (id ? timeOffApi.update(id, o) : timeOffApi.add(o)),
    onSuccess: (saved) => keep((list) => [...list.filter((o) => o.id !== saved.id), saved].sort((a, b) => a.start_date.localeCompare(b.start_date))),
    onSettled,
  });
  const undoRemove = useMutation({ mutationFn: timeOffApi.add, onSettled });
  const remove = useMutation({
    mutationFn: ({ id }: TimeOff) => timeOffApi.remove(id),
    onSuccess: (_d, gone) => {
      keep((list) => list.filter((o) => o.id !== gone.id));
      offerUndo("Time off", () => undoRemove.mutate({ start_date: gone.start_date, end_date: gone.end_date, reason: gone.reason }), "removed");
    },
    onSettled,
  });
  return {
    timeOff: query.data ?? NONE,
    // Not while it waits for a signal: a figure without it beats no figure. Nor once it has failed: a
    // later reader refetches, and pending again would take that reader off the screen, over and over.
    isPending: query.isPending && query.fetchStatus !== "paused" && query.errorUpdateCount === 0,
    save,
    remove,
  };
}
