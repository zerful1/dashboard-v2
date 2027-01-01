import { daysBetweenISO } from "@dashboard/shared";

/** Whether a day has to say its year. By the calendar alone, on New Year's Day last week was in "2026", and so was every row
 *  for months back. A day just gone can only be the last one of its name, so it says its year from half a year away; and a day
 *  that far ahead says it too, or next October would read as the one before. */
export function saysYear(iso: string, today: string): boolean {
  const ago = daysBetweenISO(iso, today);
  const sameYear = iso.slice(0, 4) === today.slice(0, 4);
  return ago >= 0 ? !sameYear && ago > 182 : !sameYear || ago < -182;
}

/** "Mon 22 Sep" for a YYYY-MM-DD, built as a LOCAL date since new Date('2026-08-16') parses as UTC. */
export function prettyDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y!, m! - 1, d!).toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

/** "24 Jun 2026", built as a LOCAL date like prettyDate. Settings' data summary. */
export function dayMonthYear(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y!, m! - 1, d!).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** "Monday 6 Oct" for a YYYY-MM-DD, built as a LOCAL date like prettyDate. Home's header. */
export function longDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y!, m! - 1, d!).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" });
}

/** "Tue 30 Sep", or "Mon 3 Nov 2025" where it says its year: History's rows and sheet title. */
export function listDate(iso: string, today: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" };
  if (saysYear(iso, today)) opts.year = "numeric";
  return new Date(y!, m! - 1, d!).toLocaleDateString(undefined, opts);
}

/** "2 Oct", or "2 Mar 2025" where it says its year: a date in a list. */
export function shortDate(iso: string, today: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", ...(saysYear(iso, today) && { year: "numeric" }) };
  return new Date(y!, m! - 1, d!).toLocaleDateString(undefined, opts);
}

// Fixed English names, not the locale's: a screen reader's label should not change with the device.
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** A local Date only to read the weekday off it (CLAUDE.md: dates are strings). */
function weekday(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return WEEKDAYS[new Date(y!, m! - 1, d!).getDay()]!;
}

/** "24–30 Sep", "28 Sep – 4 Oct": a span of days, with a year where it has to say one. */
export function rangeLabel(from: string, to: string, today: string): string {
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  // Across a year end it goes by the first day, and it is the second year that is named.
  const year = saysYear(fy === ty ? to : from, today) ? ` ${ty}` : "";
  if (fy !== ty || fm !== tm) return `${fd} ${MONTHS[fm! - 1]} – ${td} ${MONTHS[tm! - 1]}${year}`;
  return `${fd}–${td} ${MONTHS[tm! - 1]}${year}`;
}

/** "Tuesday 6 October": a date for a screen reader. */
export function spokenDate(iso: string): string {
  const [, m, d] = iso.split("-").map(Number);
  return `${weekday(iso)} ${d} ${MONTHS_LONG[m! - 1]}`;
}

/** "14 June", or "25 December 2025" outside today's year: the day flown over. */
export function dayMonth(iso: string, today: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS_LONG[m! - 1]}${iso.slice(0, 4) === today.slice(0, 4) ? "" : ` ${y}`}`;
}

/** "T": a weekday's initial, over a column. */
export function weekdayInitial(iso: string): string {
  return weekday(iso)[0]!;
}

/** "October", or "Sep 2025" where it says its year: a month in Weight's list. */
export function monthLabel(iso: string, today: string): string {
  const m = Number(iso.slice(5, 7)) - 1;
  return saysYear(iso, today) ? `${MONTHS[m]} ${iso.slice(0, 4)}` : MONTHS_LONG[m]!;
}

/** "Feb – Apr", or "Nov 2025 – Feb 2026" when either end has to say its year. */
export function monthRangeLabel(from: string, to: string, today: string): string {
  if (from.slice(0, 7) === to.slice(0, 7)) return monthLabel(from, today);
  const withYear = saysYear(from, today) || saysYear(to, today);
  const name = (iso: string) => `${MONTHS[Number(iso.slice(5, 7)) - 1]}${withYear ? ` ${iso.slice(0, 4)}` : ""}`;
  return `${name(from)} – ${name(to)}`;
}

/** "Oct": a month over a column, where the year has no room. */
export function monthShort(iso: string): string {
  return MONTHS[Number(iso.slice(5, 7)) - 1]!;
}

/** "Oct", with January carrying its year ("Jan 2026"): a month tick on a time axis. */
export function monthTick(iso: string): string {
  const m = Number(iso.slice(5, 7)) - 1;
  return m === 0 ? `Jan ${iso.slice(0, 4)}` : MONTHS[m]!;
}
