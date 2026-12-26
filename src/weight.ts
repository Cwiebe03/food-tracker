import { addDays, daysBetween } from './day'

export interface WeighIn {
  /** One weigh-in per diary day, as YYYY-MM-DD. */
  day: string
  pounds: number
}

export const AVERAGE_DAYS = 7
export const MIN_POUNDS = 50
export const MAX_POUNDS = 1000
/** A jump this big from the nearest weigh-in is probably a typing slip. */
export const SURPRISING_POUNDS = 15

export const isWeight = (pounds: number | null): pounds is number =>
  pounds !== null && pounds >= MIN_POUNDS && pounds <= MAX_POUNDS

export const sortWeighIns = (list: WeighIn[]) => [...list].sort((a, b) => (a.day < b.day ? -1 : 1))

/** The average of the weigh-ins in the 7 days ending on this day. null when there are none. */
export function averageOn(list: WeighIn[], day: string): { pounds: number; count: number } | null {
  const first = addDays(day, 1 - AVERAGE_DAYS)
  const inside = list.filter((w) => w.day >= first && w.day <= day)
  if (inside.length === 0) return null
  return { pounds: inside.reduce((sum, w) => sum + w.pounds, 0) / inside.length, count: inside.length }
}

export interface ChartPoint extends WeighIn {
  average: number
}

export function chartPoints(list: WeighIn[]): ChartPoint[] {
  return sortWeighIns(list).map((w) => ({ ...w, average: averageOn(list, w.day)!.pounds }))
}

/** Splits the average line where there were no weigh-ins for a week, so it never draws a guess. */
export function lineSegments(points: ChartPoint[]): ChartPoint[][] {
  const segments: ChartPoint[][] = []
  for (const point of points) {
    const current = segments.at(-1)
    const previous = current?.at(-1)
    if (current && previous && daysBetween(previous.day, point.day) <= AVERAGE_DAYS) current.push(point)
    else segments.push([point])
  }
  return segments
}

/** The scale always includes the goal, with round-number lines. */
export function weightScale(points: ChartPoint[], goal: number | null) {
  const values = points.flatMap((p) => [p.pounds, p.average]).concat(goal ?? [])
  const low = Math.min(...values) - 2
  const high = Math.max(...values) + 2
  const step = [2, 5, 10, 20, 50, 100, 200].find((s) => (high - low) / s <= 6) ?? 500
  const min = Math.floor(low / step) * step
  const max = Math.ceil(high / step) * step
  const ticks: number[] = []
  for (let tick = min; tick <= max; tick += step) ticks.push(tick)
  return { min, max, ticks }
}

export function isSurprising(list: WeighIn[], next: WeighIn): boolean {
  const others = list.filter((w) => w.day !== next.day)
  if (others.length === 0) return false
  const gap = (w: WeighIn) => Math.abs(daysBetween(w.day, next.day))
  const nearest = others.reduce((a, b) => (gap(b) < gap(a) ? b : a))
  return Math.abs(nearest.pounds - next.pounds) > SURPRISING_POUNDS
}
