/** Anything logged before this hour counts toward the previous day. */
export const DAY_STARTS_AT_HOUR = 4

/** The diary day for a moment, in the phone's own time zone, as YYYY-MM-DD. */
export function diaryDay(when: Date = new Date()): string {
  const day = new Date(when.getFullYear(), when.getMonth(), when.getDate())
  if (when.getHours() < DAY_STARTS_AT_HOUR) day.setDate(day.getDate() - 1)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)
}

export function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)
}

/** Such as "Jun 6", with the year when it isn't this year. */
export function formatShortDay(day: string, today = diaryDay()): string {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number]
  return new Date(year, month - 1, date).toLocaleDateString('en-CA', {
    month: 'short',
    day: 'numeric',
    ...(day.slice(0, 4) !== today.slice(0, 4) && { year: 'numeric' }),
  })
}

/** The day in words, with the year when it isn't this year. */
export function formatDayTitle(day: string, today: string): string {
  const year = day.slice(0, 4)
  return year === today.slice(0, 4) ? formatDay(day) : `${formatDay(day)}, ${year}`
}

export function formatDay(day: string): string {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number]
  return new Date(year, month - 1, date).toLocaleDateString('en-CA', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  })
}
