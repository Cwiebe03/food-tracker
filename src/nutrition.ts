export const NUTRIENTS = ['calories', 'protein', 'fat', 'carbs'] as const
export type Nutrient = (typeof NUTRIENTS)[number]

/** null means "not known". It is never treated as a real zero. */
export type Nutrients = Record<Nutrient, number | null>
export type Targets = Record<Nutrient, number>

/** Where the values came from. "Corrected" means the owner changed them. */
export const SOURCES = ['manual', 'cnf', 'cnf-corrected', 'off', 'off-corrected'] as const
export type Source = (typeof SOURCES)[number]
export const SOURCE_LABEL: Record<Source, string> = {
  manual: 'Entered by you',
  cnf: 'Health Canada',
  'cnf-corrected': 'Health Canada, changed by you',
  off: 'Open Food Facts',
  'off-corrected': 'Open Food Facts, changed by you',
}

export const BASES = ['serving', '100g', '100ml'] as const
export type Basis = (typeof BASES)[number]
export const BASIS_LABEL: Record<Basis, string> = { serving: '1 serving', '100g': '100 g', '100ml': '100 ml' }

export interface Entry {
  id: string
  /** The diary day it counts toward, as YYYY-MM-DD. */
  day: string
  loggedAt: number
  name: string
  /** What the nutrition values describe. */
  basis: Basis
  /** Servings, grams or millilitres, to match the basis. */
  amount: number
  per: Nutrients
  source: Source
  /** The saved food it came from. */
  foodId?: string
  /** The portion picked, for showing "2 × 1 large egg". The amount above is still in grams or ml. */
  portion?: { name: string; count: number }
  /** Values the source only estimated. */
  estimated?: Nutrient[]
}

export function entryNutrients(entry: Pick<Entry, 'basis' | 'amount' | 'per'>): Nutrients {
  const factor = entry.basis === 'serving' ? entry.amount : entry.amount / 100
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
