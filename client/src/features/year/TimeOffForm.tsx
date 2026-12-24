import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import type { TimeOff } from "@dashboard/shared";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { useTimeOff } from "@/hooks/useTimeOff";

/** Days away or ill. It takes the day's place in the panel, so the map stays in sight. */
export function TimeOffForm({ date, off, wide, onClose }: { date: string; off: TimeOff | null; wide: boolean; onClose: () => void }) {
  const { save, remove } = useTimeOff();
  const [from, setFrom] = useState(off?.start_date ?? date);
  const [to, setTo] = useState(off?.end_date ?? date);
  const [reason, setReason] = useState(off?.reason ?? "");
  const heading = useRef<HTMLHeadingElement>(null);
  const first = useRef<HTMLInputElement>(null);
  // A phone would open its date picker over the form, so there the heading takes the focus.
  useEffect(() => (wide ? first : heading).current?.focus({ preventScroll: true }), [wide]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    // Typed the wrong way round, they still say which days.
    const [start_date, end_date] = from <= to ? [from, to] : [to, from];
    save.mutate(
      { ...(off && { id: off.id }), start_date, end_date, reason: reason.trim() || null },
      {
        onSuccess: () => {
          toast.success("Time off saved");
          onClose();
        },
      },
    );
  };
  const busy = save.isPending || remove.isPending;
  return (
    <form onSubmit={submit} className="space-y-3 pb-2">
      <h2 ref={heading} tabIndex={-1} className="place pt-1.5 text-[19px] tracking-[-0.02em] outline-hidden lg:text-[clamp(20px,1.5vw,27px)]">
        Time off
      </h2>
      <div className="grid grid-cols-2 gap-5">
        <Field label="From" htmlFor="off-from">
          <Input ref={first} id="off-from" type="date" required value={from} onChange={(e) => setFrom(e.target.value)} className="min-w-0 appearance-none text-[17px] font-semibold" />
        </Field>
        <Field label="To" htmlFor="off-to">
          <Input id="off-to" type="date" required value={to} onChange={(e) => setTo(e.target.value)} className="min-w-0 appearance-none text-[17px] font-semibold" />
        </Field>
      </div>
      <Field label="What for, if you like" htmlFor="off-reason">
        <Input id="off-reason" maxLength={24} autoComplete="off" placeholder="Holiday" value={reason} onChange={(e) => setReason(e.target.value)} className="text-[17px] font-semibold" />
      </Field>
      <div className="flex items-center gap-[22px] pt-1">
        <Button variant="ghost" type="button" onClick={onClose} className="text-muted decoration-dim">
          Cancel
        </Button>
        {off && (
          <Button variant="ghost" type="button" disabled={busy} onClick={() => remove.mutate(off, { onSuccess: onClose })} className="text-negative decoration-negative">
            Remove
          </Button>
        )}
        <Button type="submit" loading={save.isPending} disabled={busy} className="ml-auto min-w-[150px] flex-1 lg:min-h-[52px]">
          Save
        </Button>
      </div>
    </form>
  );
}
