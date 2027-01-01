/** The line that joins a big figure to the words under it, which stand 34px in. `up` is how far it reaches towards the figure. */
export function Elbow({ up }: { up: number }) {
  return (
    <svg aria-hidden="true" width="26" height="26" className="absolute -top-3.5 left-0 overflow-visible text-muted">
      <path d={`M3 ${-up}V12L14 27H26`} fill="none" stroke="currentColor" />
    </svg>
  );
}
