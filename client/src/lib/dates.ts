import { daysBetweenISO, weekdayIndex } from "@dashboard/shared";

// Fixed English names, not the locale's: a label must not change with the device, and Safari's September is "Sept".
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const weekday = (iso: string) => WEEKDAYS[weekdayIndex(iso)]!;

/** Whether a day has to say its year. By the calendar alone, on New Year's Day last week was in "2026", and so was every row
 *  for months back. A day just gone can only be the last one of its name, so it says its year from half a year away; and a day
 *  that far ahead says it too, or next October would read as the one before. */
function saysYear(iso: string, today: string): boolean {
  const ago = daysBetweenISO(iso, today);
  const sameYear = iso.slice(0, 4) === today.slice(0, 4);
  return ago >= 0 ? !sameYear && ago > 182 : !sameYear || ago < -182;
}

/** "22 Sep" */
function dayAndMonth(iso: string): string {
  const [, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m! - 1]}`;
}

/** "24 Jun 2026": Settings' data summary. */
export function dayMonthYear(iso: string): string {
  return `${dayAndMonth(iso)} ${iso.slice(0, 4)}`;
}

/** "Monday 6 Oct", or "Monday 3 Nov 2025" where it says its year: Home's header, and the day Gym is on. */
export function longDate(iso: string, today: string): string {
  return `${weekday(iso)} ${dayMonth(iso, today)}`;
}

/** "Tue 30 Sep", or "Mon 3 Nov 2025" where it says its year: History's rows and sheet title. */
export function listDate(iso: string, today: string): string {
  return `${weekday(iso).slice(0, 3)} ${dayMonth(iso, today)}`;
}

/** "Tue 30 Sep", or "3 Nov 2025" where it says its year: for a heading with no room for the weekday as well. */
export function shortDate(iso: string, today: string): string {
  return saysYear(iso, today) ? dayMonth(iso, today) : listDate(iso, today);
}

/** "24–30 Sep", "28 Sep – 4 Oct", "28 Dec – 3 Jan": a span of days, with a year where it has to say one. */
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

/** A date's day and month from the given names, with its year where it has to say it. */
function dayOf(iso: string, today: string, months: string[]): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${months[m! - 1]}${saysYear(iso, today) ? ` ${y}` : ""}`;
}

/** "9 Nov", or "30 Sep 2025" where it says its year: a date in a list. */
export function dayMonth(iso: string, today: string): string {
  return dayOf(iso, today, MONTHS);
}

/** "14 June", or "25 December 2025" where it says its year: the day flown over. */
export function dayMonthLong(iso: string, today: string): string {
  return dayOf(iso, today, MONTHS_LONG);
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
