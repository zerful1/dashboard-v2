import { useId, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { PASSWORD_MIN_LENGTH } from "@dashboard/shared";
import { api, ApiError } from "@/lib/api";
import { writeFailureMessage } from "@/lib/queryClient";
import { useFormFailure } from "@/hooks/useFormFailure";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { FormError } from "@/components/ui/FormError";
import { Input } from "@/components/ui/Input";
import { Sheet } from "@/components/ui/Sheet";
import { SheetAction } from "@/components/ui/SheetAction";

/** The "Change password" word and the sheet it opens. */
export function ChangePassword() {
  const form = useId();
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const box = useRef<HTMLInputElement>(null);

  // Closing clears: a typed password must not wait behind a closed sheet.
  const close = () => {
    setOpen(false);
    setCurrent("");
    setNext("");
    // One still on its way isn't forgotten, or the sheet opened again would send a second.
    if (!change.isPending) change.reset();
  };

  const change = useMutation({
    mutationFn: () =>
      api("/api/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ currentPassword: current, newPassword: next }),
      }),
    meta: useFormFailure(open),
    onError: () => box.current?.focus(),
    onSuccess: () => {
      close();
      toast.success("Password changed — other devices signed out");
    },
  });
  const failed = change.error && writeFailureMessage(change.error);
  const wrong = change.error instanceof ApiError && change.error.status === 401;

  // The gate and hint read the same constant as the server's schema, so they can't drift.
  const ready = !!current && next.length >= PASSWORD_MIN_LENGTH;

  return (
    <>
      <Button variant="ghost" className="no-underline" aria-expanded={open} onClick={() => setOpen(true)}>
        Change password
      </Button>
      <Sheet open={open} onClose={close} title="Change password">
        <form
          id={form}
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (ready && !change.isPending) change.mutate();
          }}
        >
          <Field label="Current password" htmlFor="current" error={(wrong && failed) || undefined}>
            <Input
              ref={box}
              id="current"
              type="password"
              autoComplete="current-password"
              autoFocus
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
            />
          </Field>
          <Field label="New password" htmlFor="next" hint={`At least ${PASSWORD_MIN_LENGTH} characters.`}>
            <Input
              id="next"
              type="password"
              autoComplete="new-password"
              value={next}
              onChange={(e) => setNext(e.target.value)}
            />
          </Field>
          {failed && !wrong && <FormError>{failed}</FormError>}
          <SheetAction>
            <Button type="submit" form={form} loading={change.isPending} disabled={!ready}>
              Change password
            </Button>
          </SheetAction>
        </form>
      </Sheet>
    </>
  );
}
