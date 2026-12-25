import { ANNOUNCER } from "@/lib/announce";

/** Always on the page and never seen: a reader misses what is said by a place that has only just appeared. */
export function Announcer() {
  return <p id={ANNOUNCER} role="status" className="sr-only" />;
}
