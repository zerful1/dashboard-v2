import { mutationOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import { nutritionApi } from "@/api/nutrition";
import { invalidateNutritionReaders } from "@/hooks/invalidate";
import { offerUndo } from "@/lib/undoToast";
import type { DiaryEntryInput, FoodLogEntry } from "@dashboard/shared";

/** User id AND date in the key: see weightKey on why identity is structural. */
export const diaryKey = (userId: string, date: string) => ["diary", userId, date] as const;

/** A logged entry as the write that puts it back: its own time and nutrients, not looked up again. */
function asInput({ id: _id, user_id: _user, food_item_id, ...entry }: FoodLogEntry): DiaryEntryInput {
  return { ...entry, ...(food_item_id && { food_item_id }) };
}

export function useDiary(
  date: string,
  { enabled = true, errorToast = true }: { enabled?: boolean; errorToast?: boolean } = {},
) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id ?? "anon";
  const key = diaryKey(userId, date);

  const query = useQuery({
    queryKey: key,
    queryFn: () => nutritionApi.diary(date),
    enabled: !!user && enabled,
    // false only for a caller that renders the failure itself (lib/queryClient.ts).
    meta: { errorToast },
  });

  const add = mutationOptions({
    mutationFn: nutritionApi.addEntry,
    onMutate: async (input: DiaryEntryInput) => {
      // Keyed on the entry's own date, which is the page's date in practice.
      const k = diaryKey(userId, input.date);
      await qc.cancelQueries({ queryKey: k });
      const previous = qc.getQueryData<FoodLogEntry[]>(k);
      const optimistic: FoodLogEntry = {
        id: `optimistic-${Date.now()}`,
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
      qc.setQueryData<FoodLogEntry[]>(
        k,
        [...(previous ?? []), optimistic].sort((a, b) => Date.parse(a.logged_at) - Date.parse(b.logged_at)),
      );
      return { k, previous };
    },
    // Roll back only. The MutationCache in lib/queryClient.ts owns the message.
    onError: (_e, _v, ctx) => {
      if (ctx?.previous) qc.setQueryData(ctx.k, ctx.previous);
    },
    onSettled: () => invalidateNutritionReaders(qc),
  });
  const addEntry = useMutation(add);
  // The same write on its own mutation, so a failed Undo never shows as Add food's failure.
  const undoDelete = useMutation(add);

  const rescaleEntry = useMutation({
    mutationFn: ({ id, quantity }: { id: string; quantity: number }) => nutritionApi.rescaleEntry(id, quantity),
    onMutate: async ({ id, quantity }) => {
      // The day this edit belongs to, for the rollback.
      const day = key;
      await qc.cancelQueries({ queryKey: day });
      const previous = qc.getQueryData<FoodLogEntry[]>(day);
      const scale = (v: number | null, k: number) => (v === null ? null : v * k);
      qc.setQueryData<FoodLogEntry[]>(
        day,
        (previous ?? []).map((e) => {
          if (e.id !== id) return e;
          const k = quantity / e.quantity;
          return {
            ...e, quantity,
            calories: e.calories * k, protein_g: e.protein_g * k, fat_g: e.fat_g * k, carbs_g: e.carbs_g * k,
            fibre_g: scale(e.fibre_g, k), sugar_g: scale(e.sugar_g, k),
            sat_fat_g: scale(e.sat_fat_g, k), salt_g: scale(e.salt_g, k),
          };
        }),
      );
      return { day, previous };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.previous) qc.setQueryData(ctx.day, ctx.previous);
    },
    onSettled: () => invalidateNutritionReaders(qc),
  });

  const removeEntry = useMutation({
    mutationFn: nutritionApi.removeEntry,
    onMutate: async (id: string) => {
      // The day this delete belongs to, for the rollback.
      const day = key;
      await qc.cancelQueries({ queryKey: day });
      const previous = qc.getQueryData<FoodLogEntry[]>(day);
      qc.setQueryData<FoodLogEntry[]>(day, (previous ?? []).filter((e) => e.id !== id));
      return { day, previous };
    },
    onSuccess: (_d, id, { previous }) => {
      const gone = previous?.find((e) => e.id === id);
      if (gone) offerUndo(gone.name, () => undoDelete.mutate(asInput(gone)));
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.previous) qc.setQueryData(ctx.day, ctx.previous);
    },
    onSettled: () => invalidateNutritionReaders(qc),
  });

  // Not optimistic: the copy's contents come from the server; the sheet disables its button while pending.
  const copyDay = useMutation({
    mutationFn: ({ from, to }: { from: string; to: string }) => nutritionApi.copyDay(from, to),
    onSettled: () => invalidateNutritionReaders(qc),
  });

  return {
    entries: query.data ?? [],
    // isPending, not isLoading: a disabled query reports isLoading false (CLAUDE.md).
    isPending: query.isPending,
    isError: query.isError,
    // A failed refetch keeps the last good data: isError alone does not mean there is nothing to show.
    hasData: query.data !== undefined,
    refetch: query.refetch,
    addEntry,
    rescaleEntry,
    removeEntry,
    copyDay,
  };
}
