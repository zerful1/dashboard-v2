import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PASSWORD_MIN_LENGTH, type Profile } from "@dashboard/shared";
import { api } from "@/lib/api";
import { profileQuery } from "@/lib/profileQuery";
import { useAuth } from "@/auth/AuthProvider";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Field } from "@/components/ui/Field";
import { Spinner } from "@/components/ui/Spinner";
import { YourDataCard } from "@/features/settings/YourDataCard";
import { ShortcutList } from "@/features/settings/ShortcutList";
import { AppSection } from "@/features/settings/AppSection";
import { useToday } from "@/hooks/useToday";

/** Resolves `tz` to its canonical IANA name or null: browsers still differ over Asia/Calcutta and Asia/Kolkata. */
function normalizeTimeZone(tz: string): string | null {
  try {
    return new Intl.DateTimeFormat(undefined, { timeZone: tz }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
}

/** Every zone the browser knows and the server accepts, with `also` kept even where the browser's list lacks it. */
function timeZones(...also: string[]): string[] {
  // Optional call: browsers before 2022 have no list, and then only the saved zone and the device's are offered.
  const known = (Intl.supportedValuesOf?.("timeZone") ?? []).filter((z) => z === "UTC" || z.includes("/"));
  return [...new Set([...known, ...also])].sort();
}

const deviceTimeZone = () => new Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Nothing here is a submission, so failures toast via the MutationCache; the profile query renders its own error. */
export function SettingsPage() {
  const qc = useQueryClient();
  const { user, logout } = useAuth();
  // One clock for the page (CLAUDE.md).
  const today = useToday();

  const {
    data: profile,
    isLoading,
    isError,
    isFetching,
    refetch,
  } = useQuery(profileQuery);

  const saveProfile = useMutation({
    // Narrower than Partial<Profile> on purpose: a call passing user_id or updated_at should fail here.
    mutationFn: (patch: Pick<Profile, "timezone">) =>
      api<Profile>("/api/profile", { method: "PATCH", body: JSON.stringify(patch) }),
    // One at a time: arrowing through the list sends several, and they must land in order.
    scope: { id: "profile" },
    onSuccess: (updated) => {
      qc.setQueryData(["profile"], updated);
      toast.success("Saved");
    },
  });

  // What a change is saving shows at once; a failure falls back to the stored zone.
  const timezone = saveProfile.isPending ? saveProfile.variables.timezone : profile?.timezone;

  const [passwordOpen, setPasswordOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [deletePw, setDeletePw] = useState("");

  // Hiding a form clears it: a typed password must not wait behind a closed one.
  const togglePassword = (open: boolean) => {
    setPasswordOpen(open);
    setCurrent("");
    setNext("");
  };
  const toggleDelete = (open: boolean) => {
    setDeleteOpen(open);
    setDeletePw("");
  };

  const changePassword = useMutation({
    mutationFn: () =>
      api("/api/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ currentPassword: current, newPassword: next }),
      }),
    onSuccess: () => {
      togglePassword(false);
      toast.success("Password changed — other devices signed out");
    },
  });

  const deleteAccount = useMutation({
    mutationFn: () =>
      api("/api/profile", { method: "DELETE", body: JSON.stringify({ password: deletePw }) }),
    onSuccess: () => {
      window.location.href = "/login";
    },
  });

  // Before the spinner: an errored v5 query has isLoading false and no data, so it would spin forever.
  if (isError) {
    return (
      <div className="max-w-lg space-y-6">
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <div>
          <p role="alert" className="text-sm leading-relaxed text-negative">
            We couldn&apos;t load your profile. The server may still be waking up.
          </p>
          <Button variant="ghost" className="mt-2" onClick={() => void refetch()} loading={isFetching}>
            Try again
          </Button>
        </div>
      </div>
    );
  }

  if (isLoading || !profile || !timezone) return <Spinner label="Loading your profile" />;

  const device = deviceTimeZone();
  const deviceDiffers = normalizeTimeZone(device) !== normalizeTimeZone(timezone);

  return (
    <div className="max-w-lg space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>

      <ShortcutList today={today} />

      <YourDataCard />

      <Card className="space-y-4">
        <h2 className="lbl">Password</h2>
        {passwordOpen && (
          <>
            <Field label="Current password" htmlFor="current">
              <Input
                id="current"
                type="password"
                autoComplete="current-password"
                autoFocus
                value={current}
                onChange={(e) => setCurrent(e.target.value)}
              />
            </Field>
            <Field
              label="New password"
              htmlFor="next"
              hint={`At least ${PASSWORD_MIN_LENGTH} characters.`}
            >
              <Input
                id="next"
                type="password"
                autoComplete="new-password"
                value={next}
                onChange={(e) => setNext(e.target.value)}
              />
            </Field>
          </>
        )}
        <div className="flex gap-2">
          {passwordOpen && (
            <Button
              onClick={() => changePassword.mutate()}
              loading={changePassword.isPending}
              // The gate and hint read the same constant as the server's schema, so they can't drift.
              disabled={!current || next.length < PASSWORD_MIN_LENGTH}
            >
              Change password
            </Button>
          )}
          {/* One button for both, so focus stays on it when the form closes. */}
          <Button
            variant={passwordOpen ? "subtle" : "ghost"}
            aria-expanded={passwordOpen}
            disabled={changePassword.isPending}
            onClick={() => togglePassword(!passwordOpen)}
          >
            {passwordOpen ? "Cancel" : "Change password"}
          </Button>
        </div>
      </Card>

      <AppSection />

      <Card className="space-y-4">
        <h2 className="lbl">Account</h2>
        <p className="text-sm">{user?.email}</p>
        <div className="space-y-2">
          <Field label="Timezone" htmlFor="timezone" hint="Used to keep times right when you copy a day of food.">
            <select
              id="timezone"
              value={timezone}
              onChange={(e) => saveProfile.mutate({ timezone: e.target.value })}
              className="w-full rounded-xl border border-edge bg-surface px-3 py-2.5 text-sm text-text"
            >
              {timeZones(profile.timezone, timezone, device).map((z) => (
                <option key={z} value={z}>
                  {z.replaceAll("_", " ")}
                </option>
              ))}
            </select>
          </Field>
          {deviceDiffers && (
            <button
              type="button"
              onClick={() => saveProfile.mutate({ timezone: device })}
              className="py-1 text-left text-sm text-muted underline underline-offset-4 hover:text-text"
            >
              Use this device&apos;s: {device.replaceAll("_", " ")}
            </button>
          )}
        </div>
        <Button variant="ghost" onClick={() => void logout()} className="w-full">
          Sign out
        </Button>
        {deleteOpen && (
          <>
            {/* The password proves identity; the confirm below prevents a slip.
                They answer different questions, so both stay. Without this, anyone
                at an unlocked device could erase the account with one click. */}
            <Field label="Confirm with your password" htmlFor="delete-pw">
              <Input
                id="delete-pw"
                type="password"
                autoComplete="current-password"
                autoFocus
                value={deletePw}
                onChange={(e) => setDeletePw(e.target.value)}
              />
            </Field>
            <Button
              variant="danger"
              className="w-full"
              loading={deleteAccount.isPending}
              disabled={!deletePw}
              onClick={() => {
                // A native confirm on purpose: it cascades through every table the account owns.
                const ok = window.confirm(
                  `Delete the account for ${user?.email ?? "this account"} and all its data? This cannot be undone.`,
                );
                if (ok) deleteAccount.mutate();
              }}
            >
              Delete account
            </Button>
          </>
        )}
        <Button
          variant={deleteOpen ? "subtle" : "ghost"}
          className="w-full"
          aria-expanded={deleteOpen}
          disabled={deleteAccount.isPending}
          onClick={() => toggleDelete(!deleteOpen)}
        >
          {deleteOpen ? "Cancel" : "Delete account"}
        </Button>
      </Card>
    </div>
  );
}
