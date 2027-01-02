import { useAuth } from "@/auth/AuthProvider";

/** The read-only demo says so on every screen, with a way out. */
export function DemoBanner() {
  const { user, logout } = useAuth();
  if (!user?.demo) return null;
  return (
    <div role="status" className="no-halo flex min-h-11 flex-wrap items-center justify-between gap-x-4 border-b border-dim bg-bg px-side text-sm lg:px-(--m)">
      <span className="flex-1 basis-40">Demo: browse freely, changes aren&apos;t saved</span>
      <button type="button" onClick={() => void logout()} className="min-h-11 shrink-0 font-bold">
        Leave demo
      </button>
    </div>
  );
}
