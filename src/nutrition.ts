export const NUTRIENTS = ['calories', 'protein', 'fat', 'carbs'] as const
export type Nutrient = (typeof NUTRIENTS)[number]

/** null means "not known". It is never treated as a real zero. */
export type Nutrients = Record<Nutrient, number | null>
export type Targets = Record<Nutrient, number>

/** Where the values came from. A corrected food is Health Canada's, changed by the owner. */
export const SOURCES = ['manual', 'cnf', 'cnf-corrected'] as const
export type Source = (typeof SOURCES)[number]
export const SOURCE_LABEL: Record<Source, string> = {
  manual: 'Entered by you',
  cnf: 'Health Canada',
  'cnf-corrected': 'Health Canada, changed by you',
}

export type Basis = 'serving' | '100g'

export interface Entry {
  id: string
  /** The diary day it counts toward, as YYYY-MM-DD. */
  day: string
  loggedAt: number
  name: string
  /** What the nutrition values describe: one serving, or 100 g. */
  basis: Basis
  /** Servings eaten, or grams eaten when the basis is 100 g. */
  amount: number
  per: Nutrients
  source: Source
  /** The saved food it came from. */
  foodId?: string
  /** The portion picked, for showing "2 × 1 large egg". The amount above is always in grams. */
  portion?: { name: string; count: number }
}

export function entryNutrients(entry: Pick<Entry, 'basis' | 'amount' | 'per'>): Nutrients {
  const factor = entry.basis === '100g' ? entry.amount / 100 : entry.amount
  const scale = (value: number | null) => (value === null ? null : value * factor)
  return {
    calories: scale(entry.per.calories),
    protein: scale(entry.per.protein),
    fat: scale(entry.per.fat),
    carbs: scale(entry.per.carbs),
  }
}

export interface Total {
  eaten: number
  /** How many foods have no value for this nutrient. */
  missing: number
}

export function sumEntries(entries: Pick<Entry, 'basis' | 'amount' | 'per'>[]) {
  const totals: Record<Nutrient, Total> = {
    calories: { eaten: 0, missing: 0 },
    protein: { eaten: 0, missing: 0 },
    fat: { eaten: 0, missing: 0 },
    carbs: { eaten: 0, missing: 0 },
  }
  for (const entry of entries) {
    const values = entryNutrients(entry)
    for (const nutrient of NUTRIENTS) {
      const value = values[nutrient]
      if (value === null) totals[nutrient].missing += 1
      else totals[nutrient].eaten += value
    }
  }
  return totals
}

/** Whole numbers for the screen. Rounds only at the end, so small errors don't add up. */
export function remaining(target: number, eaten: number): { amount: number; over: boolean } {
  const left = Math.round(target - eaten)
  return { amount: Math.abs(left), over: left < 0 }
}

/** Standard 4/4/9 estimate. Used only as a hint beside the targets. */
export function caloriesFromMacros(t: Pick<Targets, 'protein' | 'fat' | 'carbs'>): number {
  return Math.round(t.protein * 4 + t.fat * 9 + t.carbs * 4)
}

/** Reads a typed number. Accepts a decimal comma. Returns null for anything that isn't one. */
export function parseNumber(text: string): number | null {
  const cleaned = text.trim().replace(',', '.')
  return /^(\d+\.?\d*|\.\d+)$/.test(cleaned) ? Number(cleaned) : null
}
