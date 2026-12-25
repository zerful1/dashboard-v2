import { useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { RESET_TTL_MINUTES } from "@dashboard/shared";
import { api } from "@/lib/api";
import { AuthShell } from "@/layout/AuthShell";
import { Button, buttonClass } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Field } from "@/components/ui/Field";

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string>();
  const box = useRef<HTMLInputElement>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    // Only the shape, which says nothing about whether there is an account.
    if (!/[^@\s]@[^@\s]/.test(email)) {
      setError("Enter your email address");
      box.current?.focus();
      return;
    }
    setBusy(true);
    try {
      await api("/api/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email }),
      });
    } catch {
      // Swallowed on purpose: the confirmation is unconditional, so surfacing this would let attackers probe accounts.
    } finally {
      setSent(true);
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <AuthShell
        title="Check your email"
        subtitle={`If an account exists for ${email}, a reset link is on its way. The link expires in ${RESET_TTL_MINUTES} minutes.`}
        footer={
          <Link to="/login" className={buttonClass("ghost")}>
            Back to sign in
          </Link>
        }
      />
    );
  }

  return (
    <AuthShell
      title="Reset your password"
      subtitle="We'll email you a link."
      footer={
        <Link to="/login" className={buttonClass("ghost")}>
          Back to sign in
        </Link>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field label="Email" htmlFor="email" error={error}>
          <Input
            ref={box}
            id="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setError(undefined);
            }}
          />
        </Field>
        <Button type="submit" loading={busy} className="w-full">
          Send reset link
        </Button>
      </form>
    </AuthShell>
  );
}
