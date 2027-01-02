import { useEffect, useRef } from "react";
import { Outlet, useMatches } from "react-router-dom";
import { announce } from "@/lib/announce";

/** The root element: names the browser tab after the page, from the route's `handle.title`, and says it when the page changes. */
export function TitledOutlet() {
  const title = (useMatches().at(-1)?.handle as { title?: string } | undefined)?.title;
  const said = useRef(title);
  useEffect(() => {
    document.title = title ? `${title} · Dashboard` : "Dashboard";
    // A link within a page takes the focus to the page it opens, which says its own name.
    if (title !== said.current && !document.activeElement?.matches("[data-page]")) announce(title ?? "Home");
    said.current = title;
  }, [title]);
  return <Outlet />;
}
