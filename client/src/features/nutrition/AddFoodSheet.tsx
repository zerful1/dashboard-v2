import { useRef, useState } from "react";
import { Sheet } from "@/components/ui/Sheet";
import type { useDiary } from "@/hooks/useDiary";
import { listDate } from "@/lib/dates";
import { AddFood } from "./AddFood";

export function AddFoodSheet({
  open,
  onClose,
  date,
  today = date,
  addEntry,
}: {
  open: boolean;
  onClose: () => void;
  date: string;
  /** The page's today, where the day can be one gone by. */
  today?: string;
  addEntry: ReturnType<typeof useDiary>["addEntry"];
}) {
  const past = date < today;
  // Each opening is a fresh form, even one that starts before the last has finished leaving.
  const [seen, setSeen] = useState({ open, count: 0 });
  if (seen.open !== open) setSeen({ open, count: seen.count + (open ? 1 : 0) });
  // Content outlives a close by its exit animation, so a scan's lookup can land after it.
  const openRef = useRef(open);
  openRef.current = open;

  return (
    <Sheet open={open} onClose={onClose} title={past ? `Add food to ${listDate(date, today)}` : "Add food"}>
      <AddFood key={seen.count} date={date} past={past} addEntry={addEntry} onClose={onClose} isOpen={() => openRef.current} />
    </Sheet>
  );
}
