import { useOnline } from "@/hooks/useOnline";

// Why navigator.onLine is trusted only when false: see useOnline.
export function OfflineBanner() {
  const offline = !useOnline();

  if (!offline) return null;

  return (
    <div
      // Announced when it appears, but not interrupting what is being read.
      role="status"
      aria-live="polite"
      className="no-halo flex min-h-11 items-center border-b border-caution bg-bg px-side py-1.5 text-sm text-balance lg:px-(--m)"
    >
      <span>Offline — showing saved data. Changes won&rsquo;t save.</span>
    </div>
  );
}
