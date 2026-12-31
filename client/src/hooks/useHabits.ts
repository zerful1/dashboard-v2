import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { markDay, markMonthDay, type HabitMonth, type HabitSummary } from "@dashboard/shared";
import { useAuth } from "@/auth/AuthProvider";
import { useToday } from "@/hooks/useToday";
import { habitsApi, type HabitPatch } from "@/api/habits";
import { announce } from "@/lib/announce";
import { inOrderOf } from "@/lib/inOrderOf";
import { loadState } from "@/lib/loadState";
import { lastToSettle, showAtOnce, type Shown } from "@/lib/showAtOnce";
import { useResend } from "./useResend";
import { timeOffQueryOptions } from "./useTimeOff";

/** A habit added optimistically, not yet saved: no server id, so nothing acts on it until the refetch. */
export const isUnsaved = (h: HabitSummary) => h.id.startsWith("optimistic-");

const HABIT_WRITE = ["habitWrite"] as const;

type Tick = { id: string; date: string; done: boolean };
/** The last tick sent for each habit's day. By client, so Home and the Habits page wait for each other. */
const lastSent = new WeakMap<QueryClient, Map<string, Promise<unknown>>>();
/** One after the other for the same day: a tick and its untick sent together can land the wrong way round. */
function inTurn(qc: QueryClient, v: Tick): Promise<unknown> {
  const all = lastSent.get(qc) ?? new Map<string, Promise<unknown>>();
  lastSent.set(qc, all);
  const day = `${v.id}|${v.date}`;
  const send = () => habitsApi.setDone(v.id, v.date, v.done);
  const sent = (all.get(day) ?? Promise.resolve()).then(send, send);
  all.set(day, sent);
  const over = () => void (all.get(day) === sent && all.delete(day));
  sent.then(over, over);
  return sent;
}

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
    if (!lastToSettle(qc, HABIT_WRITE)) return;
    for (const prefix of ["habits", "habitMonth", "insightsReview", "yearDays", "dataSummary"]) void qc.invalidateQueries({ queryKey: [prefix] });
  };

  /** A write shown at once. `said` is spoken once it is saved. */
  function optimistic<V>(
    run: (v: V) => Promise<unknown>,
    apply: (list: HabitSummary[], v: V) => HabitSummary[],
    said?: (v: V, before: HabitSummary[]) => string,
  ) {
    return {
      mutationKey: HABIT_WRITE,
      mutationFn: run,
      onMutate: (v: V) => showAtOnce<HabitSummary[]>(qc, key, (list) => apply(list, v)),
      onSuccess: (_d: unknown, v: V, { before }: Shown<HabitSummary[]>) => {
        if (said) announce(said(v, before ?? []));
      },
      onSettled: (_d: unknown, err: unknown, _v: V, shown: Shown<HabitSummary[]> | undefined) => {
        shown?.settled(!err);
        refresh();
      },
    };
  }

  const setDone = useMutation({
    mutationKey: HABIT_WRITE,
    mutationFn: (v: Tick) => inTurn(qc, v),
    // In the list, and in the month when it is loaded.
    onMutate: (v: Tick) => {
      const off = qc.getQueryData(timeOffQueryOptions(user?.id).queryKey);
      return Promise.all([
        showAtOnce<HabitSummary[]>(qc, key, (list) => list.map((h) => (h.id === v.id ? markDay(h, v.date, v.done, today, off) : h))),
        showAtOnce<HabitMonth>(qc, monthKey(user?.id, v.id, v.date.slice(0, 7), today), (m) => markMonthDay(m, v.date, v.done)),
      ]);
    },
    onSettled: (_d, err, _v, shown) => {
      shown?.forEach((s) => s.settled(!err));
      refresh();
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
      (list, ids) => inOrderOf(ids, list),
    ),
    // One at a time, in order, as with the exercises (useExercises).
    scope: { id: "habitOrder" },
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
