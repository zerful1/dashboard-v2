/** Under a box, why what is in it can't be saved. Give the box this id as aria-describedby. */
export function Refused({ id, children }: { id: string; children?: string }) {
  return children ? (
    <p id={id} role="alert" className="text-sm text-negative">
      {children}
    </p>
  ) : null;
}

/** What marks a box as refused, to screen readers and in its line. */
export const refusedBy = (id: string, why: string | undefined) =>
  why ? ({ "aria-invalid": true, "aria-describedby": id } as const) : {};
