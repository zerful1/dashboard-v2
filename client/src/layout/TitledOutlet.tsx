import { useEffect } from "react";
import { Outlet, useMatches } from "react-router-dom";

/** The root element: names the browser tab after the page, from the route's `handle.title`. */
export function TitledOutlet() {
  const title = (useMatches().at(-1)?.handle as { title?: string } | undefined)?.title;
  useEffect(() => {
    document.title = title ? `${title} · Dashboard` : "Dashboard";
  }, [title]);
  return <Outlet />;
}
