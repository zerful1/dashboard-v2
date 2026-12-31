import { mutationOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import { nutritionApi } from "@/api/nutrition";
import { invalidateNutritionReaders } from "@/hooks/invalidate";
import { useResend } from "@/hooks/useResend";
import { loadState } from "@/lib/loadState";
import { plural } from "@/lib/number";
import { offerUndo } from "@/lib/undoToast";
import type { DiaryEntryInput, DiaryEntryPatch, FoodLogEntry } from "@dashboard/shared";

/** User id AND date in the key: see weightKey on why identity is structural. */
export const diaryKey = (userId: string, date: string) => ["diary", userId, date] as const;

/** Every diary write, so one settling can tell whether another is still on its way. */
const DIARY_WRITE = ["diaryWrite"] as const;

// Counted as well as timed: two adds in one millisecond must not share an id.
let optimisticCount = 0;
/** A row not yet saved: it has no server id to edit, delete or copy. */
export const isSaving = (e: Pick<FoodLogEntry, "id">) => e.id.startsWith("optimistic-");

/** In the server's order, so an optimistic row or a rollback lands where the refetch will put it. */
const inOrder = (rows: FoodLogEntry[]) =>
  [...rows].sort((a, b) => Date.parse(a.logged_at) - Date.parse(b.logged_at) || a.id.localeCompare(b.id));

/** A logged entry as the write that puts it back: its own id, time and nutrients, not looked up again. */
function asInput({ user_id: _user, food_item_id, ...entry }: FoodLogEntry): DiaryEntryInput {
  return { ...entry, ...(food_item_id && { food_item_id }) };
}

export function useDiary(date: string, { enabled = true }: { enabled?: boolean } = {}) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id ?? "anon";
  const key = diaryKey(userId, date);

  const query = useQuery({
    queryKey: key,
    queryFn: () => nutritionApi.diary(date),
    enabled: !!user && enabled,
  });

  // The last write to settle refetches: a refetch before then would wipe the rows still being saved.
  const settled = () => {
    // The one settling still counts itself.
    if (qc.isMutating({ mutationKey: DIARY_WRITE }) > 1) return;
    // A day's first read may predate the write, and invalidating alone doesn't replace a read with no data yet.
    void qc.cancelQueries({ queryKey: ["diary", userId] });
    invalidateNutritionReaders(qc);
  };

  const resend = useResend();
  const add = mutationOptions({
    mutationKey: DIARY_WRITE,
    // One that Undo puts back has an id already.
    mutationFn: (input: DiaryEntryInput) => (input.id ? nutritionApi.addEntry(input) : resend(input, (id) => nutritionApi.addEntry({ ...input, id }))),
    onMutate: async (input: DiaryEntryInput) => {
      // Keyed on the entry's own date, which is the page's date in practice.
      const k = diaryKey(userId, input.date);
      // A day not loaded yet stays so: one row alone would read as the whole day, and its fetch must not be cancelled.
      if (!qc.getQueryData(k)) return undefined;
      await qc.cancelQueries({ queryKey: k });
      const optimistic: FoodLogEntry = {
        id: `optimistic-${Date.now()}-${++optimisticCount}`,
        user_id: userId,
        date: input.date,
        logged_at: input.logged_at ?? new Date().toISOString(),
        food_item_id: input.food_item_id ?? null,
        name: input.name,
        quantity: input.quantity,
        unit: input.unit,
        calories: input.calories,
        protein_g: input.protein_g,
        fat_g: input.fat_g,
        carbs_g: input.carbs_g,
        fibre_g: input.fibre_g,
        sugar_g: input.sugar_g,
        sat_fat_g: input.sat_fat_g,
        salt_g: input.salt_g,
      };
      // By time, as the server lists them: an undone delete goes back in its place.
      qc.setQueryData<FoodLogEntry[]>(k, (rows) => rows && inOrder([...rows, optimistic]));
      return { k, id: optimistic.id };
    },
    // Roll back only. The MutationCache in lib/queryClient.ts owns the message.
    // Its own row, not a snapshot: that would drop another write made since.
    onError: (_e, _v, ctx) => {
      if (ctx) qc.setQueryData<FoodLogEntry[]>(ctx.k, (rows) => rows?.filter((e) => e.id !== ctx.id));
    },
    onSettled: settled,
  });
  const addEntry = useMutation(add);
  // The same write on its own mutation, so a failed Undo never shows as Add food's failure.
  const undoDelete = useMutation(add);

  const updateEntry = useMutation({
    mutationKey: DIARY_WRITE,
    mutationFn: ({ id, ...patch }: { id: string } & DiaryEntryPatch) => nutritionApi.updateEntry(id, patch),
    onMutate: async ({ id, quantity, logged_at }) => {
      // The day this edit belongs to, for the rollback.
      const day = key;
      await qc.cancelQueries({ queryKey: day });
      const before = qc.getQueryData<FoodLogEntry[]>(day)?.find((e) => e.id === id);
      const scale = (v: number | null, k: number) => (v === null ? null : v * k);
      qc.setQueryData<FoodLogEntry[]>(
        day,
        (rows) => rows && inOrder(rows.map((e) => {
          if (e.id !== id) return e;
          const moved = { ...e, logged_at: logged_at ?? e.logged_at };
          if (quantity === undefined) return moved;
          const k = quantity / e.quantity;
          return {
            ...moved, quantity,
            calories: e.calories * k, protein_g: e.protein_g * k, fat_g: e.fat_g * k, carbs_g: e.carbs_g * k,
            fibre_g: scale(e.fibre_g, k), sugar_g: scale(e.sugar_g, k),
            sat_fat_g: scale(e.sat_fat_g, k), salt_g: scale(e.salt_g, k),
          };
        })),
      );
      return { day, before };
    },
    onError: (_e, { id }, ctx) => {
      const before = ctx?.before;
      if (before) {
        qc.setQueryData<FoodLogEntry[]>(ctx.day, (rows) => rows && inOrder(rows.map((e) => (e.id === id ? before : e))));
      }
    },
    onSettled: settled,
  });

  const removeEntry = useMutation({
    mutationKey: DIARY_WRITE,
    mutationFn: nutritionApi.removeEntry,
    onMutate: async (id: string) => {
      // The day this delete belongs to, for the rollback.
      const day = key;
      await qc.cancelQueries({ queryKey: day });
      const gone = qc.getQueryData<FoodLogEntry[]>(day)?.find((e) => e.id === id);
      qc.setQueryData<FoodLogEntry[]>(day, (rows) => rows?.filter((e) => e.id !== id));
      return { day, gone };
    },
    onSuccess: (_d, _id, { gone }) => {
      if (gone) offerUndo(gone.name, () => undoDelete.mutateAsync(asInput(gone)));
    },
    onError: (_e, id, ctx) => {
      const gone = ctx?.gone;
      if (gone) {
        // A refetch may already have brought it back.
        qc.setQueryData<FoodLogEntry[]>(ctx.day, (rows) => rows && (rows.some((e) => e.id === id) ? rows : inOrder([...rows, gone])));
      }
    },
    onSettled: settled,
  });

  const undoCopy = useMutation({ mutationKey: DIARY_WRITE, mutationFn: nutritionApi.undoCopy, onSettled: settled });

  // Not optimistic: the copy's contents come from the server; the sheet disables its button while pending.
  const copyDay = useMutation({
    mutationKey: DIARY_WRITE,
    mutationFn: (input: { from: string; to: string; ids?: string[] }) => resend(input, (id) => nutritionApi.copyDay({ ...input, id })),
    onSuccess: (copied) => {
      const n = copied.length;
      if (n > 0) offerUndo(plural(n, "food"), () => undoCopy.mutateAsync(copied.map((e) => e.id)), { gone: "copied", back: "removed" });
    },
    onSettled: settled,
  });

  return {
    entries: query.data ?? [],
    // isPending, not isLoading: a disabled query reports isLoading false (CLAUDE.md).
    ...loadState(query),
    // A failed refetch keeps the last good data: isError alone does not mean there is nothing to show.
    hasData: query.data !== undefined,
    refetch: query.refetch,
    addEntry,
    updateEntry,
    removeEntry,
    copyDay,
  };
}
