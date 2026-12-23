import { Button } from "@/components/ui/Button";
import { AuthShell } from "@/layout/AuthShell";

/** The router's errorElement: a real document navigation, since a client-side link would keep the failed tree. */
export function RouteErrorPage() {
  return (
    <AuthShell alert title="This screen failed to load." subtitle="Nothing you had saved has been lost.">
      <Button
        className="w-full"
        onClick={() => {
          window.location.href = "/";
        }}
      >
        Reload the app
      </Button>
    </AuthShell>
  );
}
