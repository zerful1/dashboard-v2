import { useState } from "react";

/** The size text is set at in the browser, in px, for a drawing that has to keep up with the words beside it. */
export function useRem(): number {
  const [rem] = useState(() => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16);
  return rem;
}
