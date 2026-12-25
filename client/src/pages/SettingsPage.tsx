import { useMutation, useMutationState, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ChevronDown } from "lucide-react";
import type { Profile } from "@dashboard/shared";
import { api } from "@/lib/api";
import { profileQuery } from "@/lib/profileQuery";
import { useAuth } from "@/auth/AuthProvider";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { YourDataCard } from "@/features/settings/YourDataCard";
import { ShortcutList } from "@/features/settings/ShortcutList";
import { AppSection } from "@/features/settings/AppSection";
import { ChangePassword } from "@/features/settings/PasswordSheet";
import { DeleteAccount } from "@/features/settings/DeleteAccountSheet";
import { bodyOf } from "@/hooks/useMapBody";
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

// Narrower than Partial<Profile> on purpose: a call passing user_id or updated_at should fail here.
type Patch = Partial<Pick<Profile, "timezone" | "map_body">>;
const SAVE = ["saveProfile"];

const deviceTimeZone = () => new Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Nothing here is a submission, so failures toast via the MutationCache; the profile query renders its own error. */
export function SettingsPage() {
  const qc = useQueryClient();
  const { user, logout } = useAuth();
  // One clock for the page (CLAUDE.md).
  const today = useToday();

  const { data: profile, isError, isFetching, refetch } = useQuery(profileQuery);

  const saveProfile = useMutation({
    mutationKey: SAVE,
    mutationFn: (patch: Patch) => api<Profile>("/api/profile", { method: "PATCH", body: JSON.stringify(patch) }),
    // One at a time: arrowing through the list sends several, and they must land in order.
    scope: { id: "profile" },
    onSuccess: (updated) => {
      qc.setQueryData(["profile"], updated);
      toast.success("Saved");
    },
  });

  // Every change being saved shows at once, the last on top; a failure falls back to what is stored.
  const saving = useMutationState({ filters: { mutationKey: SAVE, status: "pending" }, select: (m) => m.state.variables as Patch });
  const { timezone, map_body = null }: Patch = Object.assign({}, profile, ...saving);

  // Before the spinner: an errored query has no data, so it would spin forever.
  if (isError) {
    return (
      <div>
        <h1 className="sr-only">Settings</h1>
        <p role="alert" className="max-w-md text-negative">
          We couldn&apos;t load your profile. The server may still be waking up.
        </p>
        <Button variant="ghost" className="mt-2" onClick={() => void refetch()} loading={isFetching}>
          Try again
        </Button>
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
          <div className="mt-5">
            <h2 className="sr-only">Account</h2>
            <p className="[overflow-wrap:anywhere]">{user?.email}</p>
            <div className="relative w-fit max-w-full">
              <select
                aria-label="Timezone"
                aria-describedby="timezone-hint"
                value={timezone}
                onChange={(e) => saveProfile.mutate({ timezone: e.target.value })}
                className="min-h-11 max-w-full appearance-none bg-bg pr-8 text-base text-text [field-sizing:content]"
              >
                {timeZones(profile.timezone, timezone, device).map((z) => (
                  <option key={z} value={z}>
                    {z.replaceAll("_", " ")}
                  </option>
                ))}
              </select>
              <ChevronDown size={18} aria-hidden className="pointer-events-none absolute top-3.5 right-1" />
            </div>
            <p id="timezone-hint" className="lbl">
              Used to keep times right when you copy a day of food.
            </p>
            {deviceDiffers && (
              <Button variant="ghost" className="text-left" onClick={() => saveProfile.mutate({ timezone: device })}>
                Use this device&apos;s: {device.replaceAll("_", " ")}
              </Button>
            )}
            <div role="group" aria-label="Muscle map" className="mt-3 -mr-2.5 flex items-center">
              <span className="mr-1.5">Muscle map</span>
              {(["male", "female"] as const).map((s) => (
                <Button key={s} variant={bodyOf({ map_body }) === s ? "selected" : "subtle"} aria-pressed={bodyOf({ map_body }) === s} onClick={() => saveProfile.mutate({ map_body: s })}>
                  {s === "male" ? "Male" : "Female"}
                </Button>
              ))}
            </div>
          </div>
        </AppSection>
        <Button variant="ghost" className="no-underline" onClick={() => void logout()}>
          Sign out
        </Button>
        <DeleteAccount />
      </YourDataCard>
    </div>
  );
}
