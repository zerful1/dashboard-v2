import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { markDay, markMonthDay, type HabitMonth, type HabitSummary } from "@dashboard/shared";
import { useAuth } from "@/auth/AuthProvider";
import { useToday } from "@/hooks/useToday";
import { habitsApi, type HabitPatch } from "@/api/habits";
import { announce } from "@/lib/announce";
import { loadState } from "@/lib/loadState";
import { useResend } from "./useResend";
import { timeOffQueryOptions } from "./useTimeOff";

type Snapshot = { previous?: HabitSummary[] };

/** A habit added optimistically, not yet saved: no server id, so nothing acts on it until the refetch. */
export const isUnsaved = (h: HabitSummary) => h.id.startsWith("optimistic-");

/** Shared by Home and the Habits page, so ticks made on either count as one run. */
const tickKey = ["tickHabit"];
const orderKey = ["habitOrder"] as const;

/** A habit's day with ticks in flight: what the server last confirmed for it. */
type Run = { confirmed: boolean; pending: number; failed: boolean; sent: Promise<unknown> };
/** By client, so Home and the Habits page share one run. */
const tickRuns = new WeakMap<QueryClient, Map<string, Run>>();

/** Its own prefix: the list's cache entry holds another shape. */
const monthKey = (userId: string | undefined, id: string, month: string, today: string) =>
  ["habitMonth", userId ?? "anon", id, month, today] as const;

/** One habit's month ('YYYY-MM'). Ticked through useHabits' setDone, which writes here too. */
export function useHabitMonth(id: string, month: string, today: string, enabled = true) {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: monthKey(user?.id, id, month, today),
    queryFn: () => habitsApi.month(id, month, today),
    enabled: !!user && enabled,
  });
  return { data: query.data, refetch: query.refetch, ...loadState(query) };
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
  });

  // The weekly review and the map diary count each day's habits, so they are stale too.
  const refresh = () => {
    for (const prefix of ["habits", "habitMonth", "insightsReview", "yearDays", "dataSummary"]) void qc.invalidateQueries({ queryKey: [prefix] });
  };

  /** CLAUDE.md's optimistic shape: onMutate snapshots, onError rolls back only, onSettled refetches. `said` is spoken once saved. */
  function optimistic<V>(
    run: (v: V) => Promise<unknown>,
    apply: (list: HabitSummary[], v: V) => HabitSummary[],
    said?: (v: V, before: HabitSummary[]) => string,
  ) {
    return {
      mutationFn: run,
      onMutate: async (v: V): Promise<Snapshot> => {
        await qc.cancelQueries({ queryKey: key });
        const previous = qc.getQueryData<HabitSummary[]>(key);
        if (previous) qc.setQueryData<HabitSummary[]>(key, apply(previous, v));
        return { previous };
      },
      onSuccess: (_d: unknown, v: V, { previous }: Snapshot) => {
        if (said) announce(said(v, previous ?? []));
      },
      onError: (_e: unknown, _v: V, ctx: Snapshot | undefined) => {
        if (ctx?.previous) qc.setQueryData(key, ctx.previous);
      },
      onSettled: refresh,
    };
  }

  type Tick = { id: string; date: string; done: boolean };
  /** Writes one tick into the list, and into the month view when that month is loaded. */
  const mark = (v: Tick, done: boolean) => {
    const off = qc.getQueryData(timeOffQueryOptions(user?.id).queryKey);
    qc.setQueryData<HabitSummary[]>(key, (list) => list?.map((h) => (h.id === v.id ? markDay(h, v.date, done, today, off) : h)));
    qc.setQueryData<HabitMonth>(monthKey(user?.id, v.id, v.date.slice(0, 7), today), (m) => m && markMonthDay(m, v.date, done));
  };
  const runs = tickRuns.get(qc) ?? new Map<string, Run>();
  tickRuns.set(qc, runs);
  const runKey = (v: Tick) => `${user?.id}|${v.id}|${v.date}`;
  const setDone = useMutation({
    mutationKey: tickKey,
    // One after the other for the same day: a tick and its untick sent together can land the wrong way round.
    mutationFn: (v: Tick) => {
      const send = () => habitsApi.setDone(v.id, v.date, v.done);
      const run = runs.get(runKey(v))!;
      const sent = run.sent.then(send, send);
      run.sent = sent;
      return sent;
    },
    onMutate: async (v: Tick) => {
      // Before the first tick of a run, what is shown is what the server has.
      const run = runs.get(runKey(v)) ?? { confirmed: !v.done, pending: 0, failed: false, sent: Promise.resolve() };
      runs.set(runKey(v), run);
      run.pending++;
      await Promise.all([qc.cancelQueries({ queryKey: ["habitMonth"] }), qc.cancelQueries({ queryKey: key })]);
      mark(v, v.done);
    },
    onSuccess: (_d, v) => {
      const run = runs.get(runKey(v));
      if (run) run.confirmed = v.done;
    },
    onError: (_e, v) => {
      const run = runs.get(runKey(v));
      if (run) run.failed = true;
    },
    onSettled: (_d, _e, v) => {
      // Rolled back once no later tick of this day is in flight, to what the server last took.
      const run = runs.get(runKey(v));
      if (run && --run.pending === 0) {
        if (run.failed) mark(v, run.confirmed);
        runs.delete(runKey(v));
      }
      // Only the last tick of a run refetches: an earlier refetch reads the server before later ticks land.
      if (qc.isMutating({ mutationKey: tickKey }) === 1) refresh();
    },
  });
  const resend = useResend();
  const add = useMutation(
    optimistic(
      (v: Required<HabitPatch>) => resend(v, (id) => habitsApi.add({ ...v, id })),
      (list, v) => [
        ...list,
        { id: `optimistic-${list.length}`, user_id: user?.id ?? "", name: v.name, emoji: v.emoji, per_week: v.per_week,
          sort_order: list.length + 1, created_at: "", created: today, streak: 0, recent: [] },
      ],
      (v) => `${v.name} added`,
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
      () => "Saved",
    ),
  );
  const remove = useMutation(
    optimistic(
      (id: string) => habitsApi.remove(id),
      (list, id) => list.filter((h) => h.id !== id),
      (id, before) => `${before.find((h) => h.id === id)?.name ?? "Habit"} deleted`,
    ),
  );
  const reorder = useMutation({
    ...optimistic(
      (ids: string[]) => habitsApi.reorder(ids),
      (list, ids) => ids.map((id) => list.find((h) => h.id === id)).filter((h): h is HabitSummary => !!h),
    ),
    // One at a time, in order, and only the last one refetches, as with the exercises (useExercises).
    mutationKey: orderKey,
    scope: { id: orderKey[0] },
    onSettled: () => {
      if (qc.isMutating({ mutationKey: orderKey }) === 1) refresh();
    },
  });

  return {
    habits: query.data ?? [],
    today,
    ...loadState(query),
    hasData: query.data !== undefined,
    refetch: query.refetch,
    setDone,
    add,
    update,
    remove,
    reorder,
  };
}
