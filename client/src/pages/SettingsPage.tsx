import { useMutation, useMutationState } from "@tanstack/react-query";
import { toast } from "sonner";
import { loadState } from "@/lib/loadState";
import { useAuth } from "@/auth/AuthProvider";
import { Button } from "@/components/ui/Button";
import { Problem } from "@/components/ui/Problem";
import { Spinner } from "@/components/ui/Spinner";
import { YourDataCard } from "@/features/settings/YourDataCard";
import { ShortcutList } from "@/features/settings/ShortcutList";
import { TimeZoneSelect } from "@/features/settings/TimeZoneSelect";
import { AppSection } from "@/features/settings/AppSection";
import { ChangePassword } from "@/features/settings/PasswordSheet";
import { DeleteAccount } from "@/features/settings/DeleteAccountSheet";
import { bodyOf } from "@/hooks/useMapBody";
import type { ProfilePatch } from "@/api/account";
import { useProfile } from "@/hooks/useProfile";
import { useToday } from "@/hooks/useToday";

/** Resolves `tz` to its canonical IANA name or null: browsers still differ over Asia/Calcutta and Asia/Kolkata. */
function normalizeTimeZone(tz: string): string | null {
  try {
    return new Intl.DateTimeFormat(undefined, { timeZone: tz }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
}

const SAVE = ["saveProfile"];

const deviceTimeZone = () => new Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Nothing here is a submission, so failures toast via the MutationCache; the profile query renders its own error. */
export function SettingsPage() {
  const { user, logout } = useAuth();
  // One clock for the page (CLAUDE.md).
  const today = useToday();

  const { query, save } = useProfile();
  const { data: profile, refetch } = query;
  const { isError } = loadState(query);

  const saveProfile = useMutation({
    mutationKey: SAVE,
    mutationFn: save,
    // One at a time: arrowing through the list sends several, and they must land in order.
    scope: { id: "profile" },
    onSuccess: () => toast.success("Saved"),
  });

  // Every change being saved shows at once, the last on top; a failure falls back to what is stored.
  const saving = useMutationState({ filters: { mutationKey: SAVE, status: "pending" }, select: (m) => m.state.variables as ProfilePatch });
  const { timezone, map_body = null }: ProfilePatch = Object.assign({}, profile, ...saving);

  const signOut = (
    <Button variant="ghost" className="no-underline" onClick={() => void logout()}>
      Sign out
    </Button>
  );

  // Before the spinner, which would never end. A failed refresh keeps the profile it has.
  if (isError && !profile) {
    return (
      <div>
        <h1 className="sr-only">Settings</h1>
        <Problem onRetry={() => void refetch()}>Couldn&apos;t load your profile</Problem>
        {/* These don't need it. */}
        <YourDataCard beside={<ChangePassword />}>{signOut}</YourDataCard>
      </div>
    );
  }

  if (!profile || !timezone) return <Spinner label="Loading your profile" />;

  const device = deviceTimeZone();
  const deviceDiffers = normalizeTimeZone(device) !== normalizeTimeZone(timezone);

  return (
    <div className="fill-down lg:grid lg:grid-cols-[minmax(0,1.25fr)_minmax(0,.9fr)_minmax(0,1fr)] lg:items-start lg:gap-x-10 xl:grid-cols-3 xl:gap-x-[clamp(48px,6vw,110px)]">
      <h1 className="sr-only">Settings</h1>

      <ShortcutList today={today} />

      <YourDataCard beside={<ChangePassword />}>
        <AppSection>
          <div className="mt-5 w-full">
            <h2 className="sr-only">Account</h2>
            <p className="[overflow-wrap:anywhere]">{user?.email}</p>
            <TimeZoneSelect value={timezone} also={[profile.timezone, device]} onChange={(zone) => saveProfile.mutate({ timezone: zone })} />
            <p id="timezone-hint" className="lbl">
              Used to keep times right when you copy a day of food.
            </p>
            {deviceDiffers && (
              <Button variant="ghost" className="text-left" onClick={() => saveProfile.mutate({ timezone: device })}>
                Use this device&apos;s: {device.replaceAll("_", " ")}
              </Button>
            )}
            <div role="group" aria-label="Muscle map" className="mt-3 -mr-2.5 flex flex-wrap items-center">
              <span className="mr-1.5">Muscle map</span>
              {(["male", "female"] as const).map((s) => (
                <Button key={s} variant={bodyOf({ map_body }) === s ? "selected" : "subtle"} aria-pressed={bodyOf({ map_body }) === s} onClick={() => saveProfile.mutate({ map_body: s })}>
                  {s === "male" ? "Male" : "Female"}
                </Button>
              ))}
            </div>
          </div>
        </AppSection>
        {signOut}
        <DeleteAccount />
      </YourDataCard>
    </div>
  );
}
