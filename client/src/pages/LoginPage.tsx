import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "@/auth/AuthProvider";
import { ApiError } from "@/lib/api";
import { AuthShell } from "@/layout/AuthShell";
import { Arrow } from "@/components/ui/Arrow";
import { Button, buttonClass } from "@/components/ui/Button";
import { Dots } from "@/components/ui/Dots";
import { Input } from "@/components/ui/Input";
import { Field } from "@/components/ui/Field";
import { FormError } from "@/components/ui/FormError";

export function LoginPage() {
  const { user, loading, login, enterDemo } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [demoError, setDemoError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);

  if (!loading && user) return <Navigate to="/" replace />;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await login(email, password);
      void navigate("/", { replace: true });
    } catch (err) {
      // The API gives one message for wrong password and unknown email on purpose; don't be more helpful.
      setError(err instanceof ApiError ? err.message : "Could not sign in");
    } finally {
      setBusy(false);
    }
  }

  async function onDemo() {
    setDemoError(null);
    setDemoBusy(true);
    try {
      await enterDemo();
      void navigate("/", { replace: true });
    } catch (err) {
      setDemoError(err instanceof ApiError ? err.message : "Could not open the demo");
    } finally {
      setDemoBusy(false);
    }
  }

  // Most visitors are strangers and sign-ups are closed, so the demo is the one action.
  return (
    <AuthShell title="Track your training, food and habits" footer="Sign-ups are by invite only.">
      <Button type="button" loading={demoBusy} className="w-full" onClick={onDemo}>
        Try the demo
      </Button>
      <p className="mt-2.5 text-muted">Browse with made-up data. Nothing can be changed.</p>
      {demoError && (
        <div className="mt-3">
          <FormError>{demoError}</FormError>
        </div>
      )}

      <Link to="/about" data-solid className="mt-3.5 mb-5 flex min-h-[52px] items-center">
        <span className="flex w-full items-baseline">
          <span className="font-medium">About this project</span>
          <Dots />
          <span className="figure text-[19px] leading-none font-medium">How it&apos;s built</span>
        </span>
      </Link>

      <form onSubmit={onSubmit} aria-label="Sign in" className="space-y-4" noValidate>
        <Field label="Email" htmlFor="email">
          <Input
            id="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>

        <Field label="Password" htmlFor="password">
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>

        {error && <FormError>{error}</FormError>}

        <div className="flex items-center justify-between gap-4">
          <Button type="submit" variant="ghost" loading={busy} className="text-lg font-bold">
            Sign in
            <Arrow />
          </Button>
          <Link to="/forgot-password" className={buttonClass("ghost", "font-normal text-muted decoration-dim hover:text-text")}>
            Forgotten your password?
          </Link>
        </div>
      </form>
    </AuthShell>
  );
}
