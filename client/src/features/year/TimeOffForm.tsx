import { useContext, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { TIME_OFF_REASON_MAX, type TimeOff } from "@dashboard/shared";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { SheetAction, SheetBar } from "@/components/ui/SheetAction";
import { useTimeOff } from "@/hooks/useTimeOff";
import { useToday } from "@/hooks/useToday";
import { dayMonth, rangeLabel } from "@/lib/dates";
import { FOCUS } from "@/lib/focus";
import { writeFailureMessage } from "@/lib/queryClient";
import { cn } from "@/lib/cn";

/** Days away or ill. On the map it takes the day's place in the panel, so the land stays in sight; Settings has it in a sheet. */
export function TimeOffForm({ date, off: opened, wide, onClose }: { date: string; off: TimeOff | null; wide: boolean; onClose: () => void }) {
  const { timeOff, save, remove } = useTimeOff();
  // A sheet brings its own title, its Close and a bar for the action.
  const inSheet = useContext(SheetBar) !== undefined;
  const form = useId();
  const today = useToday();
  const [off, setOff] = useState(opened);
  const [from, setFrom] = useState(off?.start_date ?? date);
  const [to, setTo] = useState(off?.end_date ?? date);
  const [reason, setReason] = useState(off?.reason ?? "");
  const heading = useRef<HTMLHeadingElement>(null);
  const first = useRef<HTMLInputElement>(null);
  // A phone would open its date picker over the form, so there the heading takes the focus.
  useEffect(() => (wide ? first : heading).current?.focus({ preventScroll: true }), [wide]);

  // The map draws only up to today, so this list is the one way to a spell booked ahead.
  const others = timeOff.filter((o) => o.id !== off?.id).reverse();
  const span = (o: TimeOff) => (o.start_date === o.end_date ? dayMonth(o.start_date, today) : rangeLabel(o.start_date, o.end_date, today));
  const [start, end] = from <= to ? [from, to] : [to, from];
  const clash = others.find((o) => o.start_date <= end && o.end_date >= start);
  // Saved, though the answer was lost on the way: called a clash, it looked like a mistake of theirs.
  const landed = save.isError && clash?.start_date === start && clash.end_date === end && clash.reason === (reason.trim() || null);
  useEffect(() => {
    if (!landed) return;
    toast.success("Time off saved");
    onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as it turns out to be there
  }, [landed]);
  // What was refused was the other days.
  const moved = () => save.isError && save.reset();
  // Left behind, To would book every day between.
  const moveFrom = (day: string) => {
    moved();
    setFrom(day);
    if (day > to) setTo(day);
  };
  const open = (o: TimeOff) => {
    save.reset();
    setOff(o);
    setFrom(o.start_date);
    setTo(o.end_date);
    setReason(o.reason ?? "");
    heading.current?.focus();
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    // Typed the wrong way round, they still say which days.
    save.mutate(
      { ...(off && { id: off.id }), start_date: start, end_date: end, reason: reason.trim() || null },
      { onSuccess: onClose },
    );
  };
  const busy = save.isPending || remove.isPending;
  return (
    <form id={form} onSubmit={submit} className="relative space-y-3 pb-2">
      <h2 ref={heading} tabIndex={-1} className={inSheet ? "sr-only" : "place pt-1.5 text-[1.1875rem] tracking-[-0.02em] outline-hidden lg:text-[clamp(20px,1.5vw,27px)]"}>
        {!inSheet ? "Time off" : off ? "Edit time off" : "Add time off"}
      </h2>
      <div className="grid grid-cols-2 gap-5 large-text:grid-cols-1 large-text:gap-3">
        <Field label="From" htmlFor="off-from">
          <Input ref={first} id="off-from" type="date" required value={from} onChange={(e) => moveFrom(e.target.value)} className="min-w-0 appearance-none text-[1.0625rem] font-semibold" />
        </Field>
        <Field label="To" htmlFor="off-to">
          <Input id="off-to" type="date" required value={to} onChange={(e) => { moved(); setTo(e.target.value); }} className="min-w-0 appearance-none text-[1.0625rem] font-semibold" />
        </Field>
      </div>
      <Field label="What for, if you like" htmlFor="off-reason">
        <Input id="off-reason" maxLength={TIME_OFF_REASON_MAX} autoComplete="off" placeholder="Holiday" value={reason} onChange={(e) => setReason(e.target.value)} className="text-[1.0625rem] font-semibold" />
      </Field>
      {save.isError && !landed && (
        <p role="alert" className="text-negative">{clash ? `Already off then: ${clash.reason ?? "Time off"}, ${span(clash)}` : writeFailureMessage(save.error)}</p>
      )}
      <div className={inSheet ? "contents" : "flex items-center gap-[22px] pt-1"}>
        {!inSheet && (
          <Button variant="ghost" onClick={onClose} className="text-muted decoration-dim">
            Cancel
          </Button>
        )}
        <SheetAction>
          {off && (
            <Button variant="ghost" disabled={busy} onClick={() => remove.mutate(off, { onSuccess: onClose })} className="shrink-0 text-negative decoration-negative">
              Remove
            </Button>
          )}
          <Button type="submit" form={form} loading={save.isPending} disabled={busy} className={inSheet ? undefined : "ml-auto min-w-[150px] flex-1 lg:min-h-[52px]"}>
            Save
          </Button>
        </SheetAction>
      </div>
      {others.length > 0 && (
        <div className="pt-2">
          <h3 className="lbl mb-1">{off ? "Other time off" : "All time off"}</h3>
          <ul className={inSheet ? undefined : "relative max-h-[22vh] overflow-y-auto lg:max-h-none"}>
            {others.map((o) => (
              <li key={o.id} className="border-t border-raised">
                <button type="button" disabled={busy} onClick={() => open(o)} className={cn("flex min-h-11 w-full items-center justify-between gap-4 py-2 text-left", FOCUS)}>
                  <span className="min-w-0 font-semibold [overflow-wrap:anywhere]">{o.reason ?? "Time off"}</span>{" "}
                  <span className="tnum shrink-0 text-muted">{span(o)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </form>
  );
}
