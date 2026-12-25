/** What is on its way, beside a road still being drawn. It waits a moment, so a quick answer never flashes it. */
export function Spinner({ label = "Loading", roomKept = false }: { label?: string; /** Nothing below will move, so `fill-down` need not hold it back. */ roomKept?: boolean }) {
  return (
    <div role="status" aria-label={label} data-waiting={roomKept ? undefined : ""} className="arrive relative min-h-44 pt-1 pl-11 [animation-delay:150ms]">
      <svg aria-hidden="true" data-road width="20" height="170" className="draw-down absolute top-0 left-2.5 text-muted">
        <path d="M9 24V170" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="7 6" />
        <circle cx="9" cy="13" r="7" fill="none" stroke="currentColor" strokeWidth="1.5" />
      </svg>
      <span aria-hidden="true" className="place text-xl">
        {label}
      </span>
    </div>
  );
}
