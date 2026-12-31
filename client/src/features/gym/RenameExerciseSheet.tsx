import { useEffect, useId, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { evaluateRename, getDayName, type ExerciseNameRow } from "@dashboard/shared";
import { LIFT_BOX } from "@/lib/exerciseNames";
import { Sheet } from "@/components/ui/Sheet";
import { SheetAction } from "@/components/ui/SheetAction";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Field } from "@/components/ui/Field";
import { Problem } from "@/components/ui/Problem";
import { useAuth } from "@/auth/AuthProvider";
import { useHistoryExerciseNames } from "@/hooks/useExerciseStats";
import { useSplit } from "@/hooks/useSplit";
import { gymApi } from "@/api/gym";
import { loadState } from "@/lib/loadState";

interface Props {
  oldName: string | null;
  dayType: number;
  onClose: () => void;
  onRename: (newName: string) => void;
  isPending: boolean;
}

/** The server enforces both rules; this shows the outcome BEFORE the user commits. */
export function RenameExerciseSheet({ oldName, dayType, onClose, onRename, isPending }: Props) {
  const { user } = useAuth();
  const [value, setValue] = useState("");

  useEffect(() => {
    if (oldName) setValue(oldName);
  }, [oldName]);

  const { split, isPending: splitPending } = useSplit();
  // Logged sets hold names the template has dropped; renaming onto one merges too.
  const history = useHistoryExerciseNames();
  const names = useQuery<ExerciseNameRow[]>({
    queryKey: ["exerciseNames", user?.id ?? "anon"],
    queryFn: gymApi.listExerciseNames,
    enabled: !!user && !!oldName,
  });
  // Until both are in, a merge can't be seen coming, and it can't be undone.
  const known = !!names.data && !!history.data;
  const failed = [names, history].some((q) => !q.data && loadState(q).isError);

  const trimmed = value.trim();
  const evaluation =
    oldName && trimmed
      ? evaluateRename(
          [...(names.data ?? []), ...(history.data ?? []).map((exercise_name) => ({ exercise_name, day_type: 0 }))],
          oldName,
          dayType,
          trimmed,
          // The default split's days would hide a real clash, so check every day until it is in.
          splitPending ? undefined : split.days.map((d) => d.day_type),
        )
      : { sameDayCollision: false, collisionDay: null, mergeWith: null };

  const unchanged = trimmed === oldName;
  const canSave = known && trimmed.length > 0 && !unchanged && !evaluation.sameDayCollision;

  const form = useId();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    // Adopt the existing casing when merging, or the merge creates a case-variant split.
    if (canSave && !isPending) onRename(evaluation.mergeWith ?? trimmed);
  };

  return (
    <Sheet open={!!oldName} onClose={onClose} title="Rename exercise">
      <form id={form} onSubmit={submit} className="space-y-4">
        <Field
          label="Name"
          htmlFor="rename-input"
          error={
            !evaluation.sameDayCollision
              ? undefined
              : evaluation.collisionDay === dayType
                ? "Another exercise on this day already uses that name"
                : `${getDayName(split, evaluation.collisionDay!)} already has an exercise with that name`
          }
        >
          <Input
            id="rename-input"
            {...LIFT_BOX}
            value={value}
            autoFocus
            aria-invalid={evaluation.sameDayCollision}
            onChange={(e) => setValue(e.target.value)}
          />
        </Field>

        {evaluation.mergeWith && (
          // Renaming onto another exercise's name merges history irreversibly, so say so before it happens.
          <p className="text-sm text-caution">
            This will merge with <strong>{evaluation.mergeWith}</strong>. Their history and stats
            combine.
          </p>
        )}

        {failed && <Problem onRetry={() => void Promise.all([names.refetch(), history.refetch()])}>Couldn&apos;t load your other lifts</Problem>}

        <p className="text-sm text-muted">
          Renames everywhere this exercise appears, including past sessions.
        </p>
      </form>
      <SheetAction>
        <Button type="submit" form={form} disabled={!canSave} loading={isPending}>
          Rename
        </Button>
      </SheetAction>
    </Sheet>
  );
}
