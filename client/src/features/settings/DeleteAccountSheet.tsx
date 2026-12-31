import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/auth/AuthProvider";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { Sheet } from "@/components/ui/Sheet";

/** The red word and its sheet. The password proves identity and the confirm prevents a slip, so both stay. */
export function DeleteAccount() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const warning = `Delete the account for ${user?.email ?? "this account"} and all its data? This cannot be undone.`;

  const close = () => {
    setOpen(false);
    setPassword("");
  };

  const remove = useMutation({
    mutationFn: () => api("/api/profile", { method: "DELETE", body: JSON.stringify({ password }) }),
    onSuccess: () => {
      window.location.href = "/login";
    },
  });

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
            <Field label="Confirm with your password" htmlFor="delete-pw">
              <Input
                id="delete-pw"
                type="password"
                autoComplete="current-password"
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </Field>
          </div>
          <Button type="submit" variant="danger" loading={remove.isPending} disabled={!password}>
            Delete account
          </Button>
        </form>
      </Sheet>
    </>
  );
}
