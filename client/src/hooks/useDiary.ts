import { mutationOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import { nutritionApi } from "@/api/nutrition";
import { invalidateNutritionReaders } from "@/hooks/invalidate";
import { useResend } from "@/hooks/useResend";
import { loadState } from "@/lib/loadState";
import { plural } from "@/lib/number";
import { lastToSettle, showAtOnce, type Shown } from "@/lib/showAtOnce";
import { offerUndo } from "@/lib/undoToast";
import type { DiaryEntryInput, DiaryEntryPatch, FoodLogEntry } from "@dashboard/shared";

/** User id AND date in the key: see weightKey on why identity is structural. */
export const diaryKey = (userId: string, date: string) => ["diary", userId, date] as const;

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

  const refetch = () => {
    if (!lastToSettle(qc, DIARY_WRITE)) return;
    // A day's first read may predate the write, and invalidating alone doesn't replace a read with no data yet.
    void qc.cancelQueries({ queryKey: ["diary", userId] });
    invalidateNutritionReaders(qc);
  };
  const settled = (_d: unknown, err: unknown, _v: unknown, shown: Shown<FoodLogEntry[]> | undefined) => {
    shown?.settled(!err);
    refetch();
  };

  const resend = useResend();
  const add = mutationOptions({
    mutationKey: DIARY_WRITE,
    // One that Undo puts back has an id already.
    mutationFn: (input: DiaryEntryInput) => (input.id ? nutritionApi.addEntry(input) : resend(input, (id) => nutritionApi.addEntry({ ...input, id }))),
    onMutate: (input: DiaryEntryInput) => {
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
      // Keyed on the entry's own date, which is the page's date in practice.
      return showAtOnce<FoodLogEntry[]>(qc, diaryKey(userId, input.date), (rows) => inOrder([...rows, optimistic]));
    },
    onSettled: settled,
  });
  const addEntry = useMutation(add);
  // The same write on its own mutation, so a failed Undo never shows as Add food's failure.
  const undoDelete = useMutation(add);

  const updateEntry = useMutation({
    mutationKey: DIARY_WRITE,
    mutationFn: ({ id, ...patch }: { id: string } & DiaryEntryPatch) => nutritionApi.updateEntry(id, patch),
    onMutate: ({ id, quantity, logged_at }) => {
      const scale = (v: number | null, k: number) => (v === null ? null : v * k);
      return showAtOnce<FoodLogEntry[]>(qc, key, (rows) =>
        inOrder(rows.map((e) => {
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
    },
    onSettled: settled,
  });

  const removeEntry = useMutation({
    mutationKey: DIARY_WRITE,
    mutationFn: nutritionApi.removeEntry,
    onMutate: (id: string) => showAtOnce<FoodLogEntry[]>(qc, key, (rows) => rows.filter((e) => e.id !== id)),
    onSuccess: (_d, id, { before }) => {
      const gone = before?.find((e) => e.id === id);
      if (gone) offerUndo(gone.name, () => undoDelete.mutateAsync(asInput(gone)));
    },
    onSettled: settled,
  });

  const undoCopy = useMutation({ mutationKey: DIARY_WRITE, mutationFn: nutritionApi.undoCopy, onSettled: refetch });

  // Not optimistic: the copy's contents come from the server; the sheet disables its button while pending.
  const copyDay = useMutation({
    mutationKey: DIARY_WRITE,
    mutationFn: (input: { from: string; to: string; ids?: string[] }) => resend(input, (id) => nutritionApi.copyDay({ ...input, id })),
    onSuccess: (copied) => {
      const n = copied.length;
      if (n > 0) offerUndo(plural(n, "food"), () => undoCopy.mutateAsync(copied.map((e) => e.id)), { gone: "copied", back: "removed" });
    },
    onSettled: refetch,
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
