/** Anything logged before this hour counts toward the previous day. */
export const DAY_STARTS_AT_HOUR = 4

/** The diary day for a moment, in the phone's own time zone, as YYYY-MM-DD. */
export function diaryDay(when: Date = new Date()): string {
  const day = new Date(when.getFullYear(), when.getMonth(), when.getDate())
  if (when.getHours() < DAY_STARTS_AT_HOUR) day.setDate(day.getDate() - 1)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`
}

export function formatDay(day: string): string {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number]
  return new Date(year, month - 1, date).toLocaleDateString('en-CA', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  })
}
