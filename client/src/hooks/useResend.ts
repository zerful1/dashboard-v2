import { useCallback, useRef } from "react";

/** After this long the same thing again is another of it: the second coffee of the day. */
const RETRY_MS = 2 * 60 * 1000;

/** Not randomUUID, which a browser has only on https and localhost. */
function newId(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x0f) | 0x80;
  const hex = Array.from(b, (n) => n.toString(16).padStart(2, "0")).join("");
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
}

/** Sends something new under an id of its own, and under the same one when it is sent again after a failure: the first may
 *  have been saved and only its answer lost, and the server then keeps the one it has. */
export function useResend() {
  const unsure = useRef<{ what: string; id: string; at: number } | null>(null);
  return useCallback(async <T>(input: unknown, send: (id: string) => Promise<T>): Promise<T> => {
    const what = JSON.stringify(input);
    const was = unsure.current;
    const id = was?.what === what && Date.now() - was.at < RETRY_MS ? was.id : newId();
    try {
      const saved = await send(id);
      if (unsure.current?.id === id) unsure.current = null;
      return saved;
    } catch (err) {
      unsure.current = { what, id, at: Date.now() };
      throw err;
    }
  }, []);
}
