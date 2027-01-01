import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Button, buttonClass } from "@/components/ui/Button";
import { useOnline } from "@/hooks/useOnline";
import { BUILD_DATE, BUILD_SHA, versionText } from "@/lib/buildInfo";
import { refreshApp } from "@/lib/refreshApp";

/** The version running, a way to get the latest, and the project page; `children` sit between. */
export function AppSection({ children }: { children?: ReactNode }) {
  const qc = useQueryClient();
  const online = useOnline();
  const [busy, setBusy] = useState(false);
  const [unreachable, setUnreachable] = useState(false);

  return (
    <div className="flex w-full flex-col items-start">
      <h2 className="sr-only">App</h2>
      <p className="tnum">{versionText(BUILD_SHA, BUILD_DATE)}</p>
      {/* Not offline: with the caches emptied and no signal, nothing could load again. */}
      <Button
        variant="ghost"
        className="no-underline"
        disabled={!online}
        loading={busy}
        onClick={async () => {
          setBusy(true);
          setUnreachable(false);
          // True means a reload is under way; false means nothing was touched.
          if (!(await refreshApp(qc))) {
            setUnreachable(true);
            setBusy(false);
          }
        }}
      >
        Refresh the app
      </Button>
      <p className="lbl">
        {!online
          ? "Needs a connection"
          : unreachable
            ? "Couldn't reach the server, so nothing was cleared."
            : "For when it looks out of date. Your data stays on the server."}
      </p>
      {children}
      <Link to="/about" className={buttonClass("ghost", "mt-4 no-underline")}>
        About this project
      </Link>
    </div>
  );
}
