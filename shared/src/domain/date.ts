export function toLocalISO(d: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Today in an IANA timezone: a deployed server is UTC for everyone, so pass `profiles.timezone`. */
export function todayISO(timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

/** Shift a YYYY-MM-DD by whole days: UTC calendar arithmetic, so DST is no special case. */
export function shiftISO(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

/** Whole days from `from` to `to`, negative when `to` is earlier; the UTC cursor of shiftISO. */
export function daysBetweenISO(from: string, to: string): number {
  const utc = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    return Date.UTC(y!, m! - 1, d!);
  };
  return Math.round((utc(to) - utc(from)) / 86_400_000);
}

/** A YYYY-MM-DD that names a day that exists: no 30 February, no month 13. */
export function isRealDate(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m! - 1 && dt.getUTCDate() === d;
}

/** Monday = 0 … Sunday = 6. The same UTC calendar cursor as shiftISO, so no local midnight can move it. */
export function weekdayIndex(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return (new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay() + 6) % 7;
}

/** A real date that falls on a Monday: how a Monday-to-Sunday week is named. */
export const isMonday = (iso: string): boolean => isRealDate(iso) && weekdayIndex(iso) === 0;

/** The Monday of the week holding `iso`. */
export const mondayOf = (iso: string): string => shiftISO(iso, -weekdayIndex(iso));
