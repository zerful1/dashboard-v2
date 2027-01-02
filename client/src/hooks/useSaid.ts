import { useEffect, useRef } from "react";
import { announce } from "@/lib/announce";

/** Reads out an answer that changes as someone types or presses, once they have stopped. Not the one it opened with. */
export function useSaid(words: string): void {
  const said = useRef(words);
  useEffect(() => {
    if (words === said.current) return;
    const wait = setTimeout(() => {
      said.current = words;
      announce(words);
    }, 700);
    return () => clearTimeout(wait);
  }, [words]);
}
