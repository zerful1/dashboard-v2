import { Navigate, useLocation } from "react-router-dom";
import type { ReactNode } from "react";
import { useAuth } from "./AuthProvider";
import { Spinner } from "@/components/ui/Spinner";
import { Button } from "@/components/ui/Button";
import { AuthShell } from "@/layout/AuthShell";

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, loading, sessionError, refreshAuth } = useAuth();
  const location = useLocation();

  // "Still checking" must not redirect, or every returning user bounces to /login before /me resolves.
  if (loading) {
    return (
      // Where a page's own wait stands, so the two are one.
      <div className="px-side pt-28 sideways:pt-18 lg:px-(--m)">
        <Spinner label="Checking your session" />
      </div>
    );
  }

  // A non-401 failure means the check broke, not that the user is signed out: offer a retry, never a redirect.
  if (sessionError) {
    return (
      <AuthShell alert title="Something went wrong reaching the server." subtitle="We couldn't check your session.">
        <Button className="w-full" onClick={() => void refreshAuth()}>
          Try again
        </Button>
      </AuthShell>
    );
  }

  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;

  return <>{children}</>;
}
