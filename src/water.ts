import { parseNumber } from './nutrition'

/** Total water for one diary day. */
export interface WaterDay {
  day: string
  ml: number
}

export const QUICK_ML = [250, 500]
/** More than this in a day, or as a goal, is almost certainly a typing slip. */
export const MAX_DAY_ML = 20_000
export const MIN_GOAL_ML = 500
export const MAX_GOAL_ML = 10_000

export const isWaterAmount = (ml: number) => ml > 0 && ml <= MAX_DAY_ML
export const isWaterGoal = (ml: number) => ml >= MIN_GOAL_ML && ml <= MAX_GOAL_ML

/** Such as "1.25 L" or "3 L". */
export const formatLitres = (ml: number) => `${Number((ml / 1000).toFixed(2))} L`

/** Adds or takes away, staying between nothing and the daily limit. */
export const changeWater = (ml: number, by: number) => Math.min(MAX_DAY_ML, Math.max(0, ml + by))

/** Blank means none. undefined means it can't be used. */
export function readAmount(text: string): number | undefined {
  if (!text.trim()) return 0
  const ml = parseNumber(text)
  if (ml === null || ml > MAX_DAY_ML) return undefined
  return Math.round(ml)
}

/** Reads a goal typed in litres. Blank means no goal. undefined means it can't be used. */
export function readGoal(text: string): number | null | undefined {
  if (!text.trim()) return null
  const litres = parseNumber(text)
  const ml = litres === null ? 0 : Math.round(litres * 1000)
  return isWaterGoal(ml) ? ml : undefined
}
