import { useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { RESET_TTL_MINUTES } from "@dashboard/shared";
import { ApiError, api } from "@/lib/api";
import { failureMessage } from "@/lib/queryClient";
import { AuthShell } from "@/layout/AuthShell";
import { Button, buttonClass } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Field } from "@/components/ui/Field";
import { FormError } from "@/components/ui/FormError";

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [refused, setRefused] = useState<string>();
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLInputElement>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    // Only the shape, which says nothing about whether there is an account.
    if (!/[^@\s]@[^@\s]/.test(email)) {
      setRefused("Enter your email address");
      box.current?.focus();
      return;
    }
    setBusy(true);
    try {
      await api("/api/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email }),
      });
      setSent(true);
    } catch (err) {
      // No answer, or too many asked for, is the same for any address. Any other fault could be one that only a real
      // account meets, so it reads as sent.
      const why = failureMessage(err);
      if (why === "You're offline") setError(`${why}. Nothing was sent.`);
      else if (!(err instanceof ApiError) || err.code === "timeout") setError(`${why}. Check your email before you try again.`);
      else if (err.status === 429) setError(why);
      else setSent(true);
    } finally {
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
        <Field label="Email" htmlFor="email" error={refused}>
          <Input
            ref={box}
            id="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setRefused(undefined);
            }}
          />
        </Field>
        {error && <FormError>{error}</FormError>}
        <Button type="submit" loading={busy} className="w-full">
          Send reset link
        </Button>
      </form>
    </AuthShell>
  );
}
