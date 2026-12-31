import { useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import { writeFailureMessage } from "@/lib/queryClient";
import { useAuth } from "@/auth/AuthProvider";
import { useFormFailure } from "@/hooks/useFormFailure";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { FormError } from "@/components/ui/FormError";
import { Input } from "@/components/ui/Input";
import { Sheet } from "@/components/ui/Sheet";

/** The red word and its sheet. The password proves identity and the confirm prevents a slip, so both stay. */
export function DeleteAccount() {
  const { user, accountDeleted } = useAuth();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const box = useRef<HTMLInputElement>(null);
  const warning = `Delete the account for ${user?.email ?? "this account"} and all its data? This cannot be undone.`;

  const close = () => {
    setOpen(false);
    setPassword("");
    // One still on its way isn't forgotten, or the sheet opened again would send a second.
    if (!remove.isPending) remove.reset();
  };

  const remove = useMutation({
    mutationFn: () => api("/api/profile", { method: "DELETE", body: JSON.stringify({ password }) }),
    meta: useFormFailure(open),
    onError: () => box.current?.focus(),
    onSuccess: () => {
      accountDeleted();
      toast.success("Account deleted");
    },
  });

  const failed = remove.error && writeFailureMessage(remove.error);
  const wrong = remove.error instanceof ApiError && remove.error.status === 401;
  return (
    <>
      <Button variant="ghost" className="font-medium text-negative no-underline decoration-negative" aria-expanded={open} onClick={() => setOpen(true)}>
        Delete account
      </Button>
      <Sheet open={open} onClose={close} title="Delete account">
        <form
          className="flex flex-col items-start gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            // A native confirm on purpose: it cascades through every table the account owns.
            if (window.confirm(warning)) remove.mutate();
          }}
        >
          <p className="[overflow-wrap:anywhere]">{warning}</p>
          <div className="w-full">
            <Field label="Confirm with your password" htmlFor="delete-pw" error={(wrong && failed) || undefined}>
              <Input
                ref={box}
                id="delete-pw"
                type="password"
                autoComplete="current-password"
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </Field>
          </div>
          {failed && !wrong && <FormError>{failed}</FormError>}
          <Button type="submit" variant="danger" loading={remove.isPending} disabled={!password}>
            Delete account
          </Button>
        </form>
      </Sheet>
    </>
  );
}
