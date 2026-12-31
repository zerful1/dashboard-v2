import { useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { RecordEvent } from "@dashboard/shared";
import { Button } from "@/components/ui/Button";
import { Dots } from "@/components/ui/Dots";
import { orderRecords, recordLine } from "./recordLine";

const SHOWN = 5;

/** Records, biggest jump first, each opening its lift in Gym: 5 shown, the rest behind "N more"; the parent changes `key` to close it. */
export function RecordList({ title, events, empty }: { title: string; events: RecordEvent[]; empty: string }) {
  const [all, setAll] = useState(false);
  const ordered = orderRecords(events);
  const shown = all ? ordered : ordered.slice(0, SHOWN);
  const list = useRef<HTMLUListElement>(null);
  // Once pressed "N more" goes, so its focus passes to the first of what it brought.
  useLayoutEffect(() => {
    if (all) list.current?.querySelectorAll("a")[SHOWN]?.focus({ preventScroll: true });
  }, [all]);

  return (
    <section>
      <div className="flex items-baseline gap-2.5">
        <h2 className="place text-[1.1875rem]">{title}</h2>
        {events.length > 0 && <span className="figure text-[1.625rem] font-normal text-muted">{events.length}</span>}
      </div>
      {events.length === 0 ? (
        <p className="mt-2 text-muted">{empty}</p>
      ) : (
        <>
          <ul ref={list} aria-label={title} className="mt-1">
            {shown.map((e) => {
              const l = recordLine(e);
              return (
                // One record per exercise per date, so this key is unique.
                <li key={`${e.date}-${e.exercise_name}`}>
                  <Link to="/gym" state={{ lift: e.exercise_name }} className="group flex min-h-11 items-baseline py-2.5 large-text:flex-wrap">
                    <span className="min-w-0 leading-tight [overflow-wrap:anywhere] group-hover:underline group-hover:underline-offset-4">{e.exercise_name}</span>
                    <Dots />
                    <span className="figure ml-auto text-xl font-normal whitespace-nowrap">
                      {l.value} <span className="text-good">{l.change}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          {!all && ordered.length > SHOWN && (
            <Button variant="subtle" className="px-0 underline decoration-dim underline-offset-[6px]" onClick={() => setAll(true)}>
              {ordered.length - SHOWN} more
            </Button>
          )}
        </>
      )}
    </section>
  );
}
