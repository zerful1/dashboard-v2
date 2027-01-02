import type { KeyboardEvent } from "react";
import { plainKey } from "./plainKey";

/** Left, Right, Home and End along things that are one stop for Tab between them. A row of days ends; `round` goes on. In a grid, Up and Down go by `across`. */
export function alongRow(e: KeyboardEvent<HTMLElement>, of: string, round = false, across = 0): void {
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>(of)];
  const at = all.indexOf(e.target as HTMLElement);
  const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: all.length - 1, ...(across && { ArrowUp: at - across, ArrowDown: at + across }) }[plainKey(e)];
  if (at < 0 || to === undefined) return;
  e.preventDefault();
  (round ? all.at(to % all.length) : all[to])?.focus();
}
