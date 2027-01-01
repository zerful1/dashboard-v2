import { Calendar } from "lucide-react";
import { toLocalISO } from "@dashboard/shared";
import { listDate } from "@/lib/dates";
import { DateOver } from "./DateOver";

/** A date as one line to write on: the day in words, with the native picker over it. */
export function DateSelector({
  value,
  onChange,
  today: pageToday,
}: {
  value: string;
  onChange: (d: string) => void;
  /** The page's today (CLAUDE.md, one clock per page). Without it, the clock's. */
  today?: string;
}) {
  const today = pageToday ?? toLocalISO();
  const words = value === today ? "Today" : listDate(value, today);
  return (
    <DateOver
      date={value}
      onDate={onChange}
      today={today}
      now={words}
      className="flex min-h-12 w-full items-center justify-between border-b border-dim text-xl font-medium focus-within:border-accent"
    >
      <span>{words}</span>
      <Calendar size={18} className="text-text" />
    </DateOver>
  );
}
