import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { markDay, markMonthDay, type HabitMonth, type HabitSummary } from "@dashboard/shared";
import { useAuth } from "@/auth/AuthProvider";
import { useToday } from "@/hooks/useToday";
import { habitsApi, type HabitPatch } from "@/api/habits";

type Snapshot = { previous?: HabitSummary[] };

/** A habit added optimistically, not yet saved: no server id, so nothing acts on it until the refetch. */
export const isUnsaved = (h: HabitSummary) => h.id.startsWith("optimistic-");

/** Shared by Home and the Habits page, so ticks made on either count as one run. */
const tickKey = ["tickHabit"];

/** Its own prefix: the list's cache entry holds another shape. */
const monthKey = (userId: string | undefined, id: string, month: string, today: string) =>
  ["habitMonth", userId ?? "anon", id, month, today] as const;

/** One habit's month ('YYYY-MM'). Ticked through useHabits' setDone, which writes here too. */
export function useHabitMonth(id: string, month: string, today: string, enabled = true) {
  const { user } = useAuth();
  return useQuery({
    queryKey: monthKey(user?.id, id, month, today),
    queryFn: () => habitsApi.month(id, month, today),
    enabled: !!user && enabled,
    // The sheet renders its own failure, and a road shows the days it has.
    meta: { errorToast: false },
  });
}

/** Habits for Home and the Habits page; `today` is in the key, so the screens roll over at midnight. */
export function useHabits() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const today = useToday();
  const key = ["habits", user?.id ?? "anon", today] as const;

  const query = useQuery({
    queryKey: key,
    queryFn: () => habitsApi.list(today),
    enabled: !!user,
    // Both screens render their own failure.
    meta: { errorToast: false },
  });

  // The weekly review and the map diary count each day's habits, so they are stale too.
  const refresh = () => {
    for (const prefix of ["habits", "habitMonth", "insightsReview", "yearDays"]) void qc.invalidateQueries({ queryKey: [prefix] });
  };

  /** CLAUDE.md's optimistic shape: onMutate snapshots, onError rolls back only, onSettled refetches. */
  function optimistic<V>(
    run: (v: V) => Promise<unknown>,
    apply: (list: HabitSummary[], v: V) => HabitSummary[],
    /** Undo just this write on the current list: a whole-snapshot rollback would revive an earlier tick. */
    undo?: (list: HabitSummary[], v: V) => HabitSummary[],
  ) {
    return {
      mutationFn: run,
      onMutate: async (v: V): Promise<Snapshot> => {
        await qc.cancelQueries({ queryKey: key });
        const previous = qc.getQueryData<HabitSummary[]>(key);
        if (previous) qc.setQueryData<HabitSummary[]>(key, apply(previous, v));
        return { previous };
      },
      onError: (_e: unknown, v: V, ctx: Snapshot | undefined) => {
        const current = qc.getQueryData<HabitSummary[]>(key);
        if (undo && current) qc.setQueryData<HabitSummary[]>(key, undo(current, v));
        else if (ctx?.previous) qc.setQueryData(key, ctx.previous);
      },
      onSettled: refresh,
    };
  }

  type Tick = { id: string; date: string; done: boolean };
  /** The same tick in the month view, when that month is loaded. */
  const markMonth = (v: Tick, done: boolean) =>
    qc.setQueryData<HabitMonth>(monthKey(user?.id, v.id, v.date.slice(0, 7), today), (m) => m && markMonthDay(m, v.date, done));
  const tick = optimistic(
    (v: Tick) => habitsApi.setDone(v.id, v.date, v.done),
    (list, v) => list.map((h) => (h.id === v.id ? markDay(h, v.date, v.done, today) : h)),
    // Ticks come in quick runs, so each one undoes only itself.
    (list, v) => list.map((h) => (h.id === v.id ? markDay(h, v.date, !v.done, today) : h)),
  );
  const setDone = useMutation({
    ...tick,
    mutationKey: tickKey,
    onMutate: async (v: Tick) => {
      await qc.cancelQueries({ queryKey: ["habitMonth"] });
      const ctx = await tick.onMutate(v);
      markMonth(v, v.done);
      return ctx;
    },
    onError: (e: unknown, v: Tick, ctx: Snapshot | undefined) => {
      tick.onError(e, v, ctx);
      markMonth(v, !v.done);
    },
    // Only the last tick of a run refetches: an earlier refetch reads the server before later ticks land.
    onSettled: () => {
      if (qc.isMutating({ mutationKey: tickKey }) === 1) refresh();
    },
  });
  const add = useMutation(
    optimistic(
      (v: Required<HabitPatch>) => habitsApi.add(v),
      (list, v) => [
        ...list,
        { id: `optimistic-${list.length}`, user_id: user?.id ?? "", name: v.name, emoji: v.emoji, per_week: v.per_week,
          sort_order: list.length + 1, created_at: "", streak: 0, recent: [] },
      ],
    ),
  );
  const update = useMutation(
    optimistic(
      ({ id, ...patch }: HabitPatch & { id: string }) => habitsApi.update(id, patch),
      (list, v) =>
        list.map((h) =>
          h.id === v.id
            ? { ...h, ...(v.name !== undefined && { name: v.name }), ...(v.emoji !== undefined && { emoji: v.emoji }),
                // Days and weeks are counted differently, so the streak waits for the refetch.
                ...(v.per_week !== undefined && { per_week: v.per_week, streak: 0 }) }
            : h,
        ),
    ),
  );
  const remove = useMutation(optimistic((id: string) => habitsApi.remove(id), (list, id) => list.filter((h) => h.id !== id)));
  const reorder = useMutation(
    optimistic(
      (ids: string[]) => habitsApi.reorder(ids),
      (list, ids) => ids.map((id) => list.find((h) => h.id === id)).filter((h): h is HabitSummary => !!h),
    ),
  );

  return {
    habits: query.data ?? [],
    today,
    isPending: query.isPending,
    isError: query.isError,
    hasData: query.data !== undefined,
    refetch: query.refetch,
    setDone,
    add,
    update,
    remove,
    reorder,
  };
}
