export function distinctLoggedDates(entries: { date: string }[]): string[] {
  return [...new Set(entries.map(e => e.date))].sort()
}
