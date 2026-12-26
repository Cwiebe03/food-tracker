import { type Basis, type Entry, type Nutrient, type Nutrients, NUTRIENTS, type Source } from './nutrition'

export interface Portion {
  name: string
  /** Weight in grams, or millilitres for a food measured per 100 ml. */
  grams: number
}

/** How a food was last logged, so it can be filled in next time. */
export interface LastAmount {
  amount: number
  /** A portion name, or null for plain grams or servings. */
  portion: string | null
}

export interface Food {
  /** "cnf:2943" for Health Canada, "off:<barcode>" for Open Food Facts, "my:…" for typed in. */
  id: string
  source: 'cnf' | 'off' | 'manual'
  name: string
  basis: Basis
  per: Nutrients
  portions: Portion[]
  /** Values the source only estimated. */
  estimated?: Nutrient[]
  /** The owner's version. The source's own values above stay untouched. */
  correction?: { name: string; per: Nutrients }
  favourite: boolean
  lastUsed: number | null
  lastAmount?: LastAmount
}

export const foodName = (food: Food) => food.correction?.name ?? food.name
export const foodPer = (food: Food) => food.correction?.per ?? food.per
export const foodSource = (food: Food): Source => (food.correction && food.source !== 'manual' ? `${food.source}-corrected` : food.source)

/** Whether there's anything about this food worth keeping on the phone. */
export const isWorthKeeping = (food: Food) =>
  food.source === 'manual' || food.favourite || food.lastUsed !== null || food.correction !== undefined

export const samePer = (a: Nutrients, b: Nutrients) => NUTRIENTS.every((n) => a[n] === b[n])

/** Finds a typed-in food with the same details, so repeats don't fill up the list. */
export function findSameFood(foods: Food[], food: Pick<Food, 'name' | 'basis' | 'per'>): Food | undefined {
  return foods.find(
    (f) =>
      f.source === 'manual' &&
      f.name.toLowerCase() === food.name.toLowerCase() &&
      f.basis === food.basis &&
      samePer(f.per, food.per),
  )
}

export const RECENT_LIMIT = 20

export function splitSaved(foods: Food[]) {
  return {
    favourites: foods
      .filter((f) => f.favourite)
      .sort((a, b) => foodName(a).localeCompare(foodName(b), 'en-CA')),
    recents: foods
      .filter((f) => !f.favourite && f.lastUsed !== null)
      .sort((a, b) => b.lastUsed! - a.lastUsed!)
      .slice(0, RECENT_LIMIT),
  }
}

export function makeEntry(
  food: Food,
  chosen: LastAmount,
  when: { id: string; day: string; loggedAt: number },
): Entry {
  const portion = food.portions.find((p) => p.name === chosen.portion)
  return {
    ...when,
    name: foodName(food),
    basis: food.basis,
    amount: portion ? chosen.amount * portion.grams : chosen.amount,
    per: foodPer(food),
    source: foodSource(food),
    foodId: food.id,
    ...(food.estimated && !food.correction && { estimated: food.estimated }),
    ...(portion && { portion: { name: portion.name, count: chosen.amount } }),
  }
}

/** The file made by scripts/build-cnf.mjs. */
export interface CnfFile {
  portions: string[]
  foods: [
    code: number,
    name: string,
    otherNames: string,
    calories: number | null,
    protein: number | null,
    fat: number | null,
    carbs: number | null,
    portions: [name: number, grams: number][],
    babyFood: 0 | 1,
  ][]
}

export interface CnfItem {
  food: Food
  otherNames: string
  babyFood: boolean
}

export function readCnf(file: CnfFile): CnfItem[] {
  return file.foods.map(([code, name, otherNames, calories, protein, fat, carbs, portions, baby]) => ({
    food: {
      id: `cnf:${code}`,
      source: 'cnf',
      name,
      basis: '100g',
      per: { calories, protein, fat, carbs },
      portions: portions.map(([i, grams]) => ({ name: file.portions[i]!, grams })),
      favourite: false,
      lastUsed: null,
    },
    otherNames,
    babyFood: baby === 1,
  }))
}

let cnf: Promise<CnfItem[]> | undefined

/** Saved with the app, so it also loads offline. */
export function loadCnf(): Promise<CnfItem[]> {
  cnf ??= fetch(`${import.meta.env.BASE_URL}data/cnf-2026.json`)
    .then(async (response) => {
      if (!response.ok) throw new Error(`Food list: ${response.status}`)
      return readCnf((await response.json()) as CnfFile)
    })
    .catch((error) => {
      cnf = undefined // let the next try load it again
      throw error
    })
  return cnf
}
