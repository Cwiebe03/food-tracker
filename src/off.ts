import type { Food, Portion } from './foods'
import { type Basis, type Nutrient, type Nutrients, NUTRIENTS } from './nutrition'

// Packaged foods from Open Food Facts (Open Database License).
// Their limits: about 10 searches and 15 product pages a minute, so search only when asked.
const SEARCH_URL = 'https://search.openfoodfacts.org/search'
const PRODUCT_URL = 'https://world.openfoodfacts.org/api/v3.6/product/'
const TIMEOUT_MS = 15_000
const SEARCHES_PER_MINUTE = 8

/** A problem worth showing to the person, in plain words. */
export class OffError extends Error {}

/** The product isn't there, so trying again won't help. */
export class NotFoundError extends OffError {
  constructor() {
    super('That product isn’t on Open Food Facts.')
  }
}

export interface PackagedHit {
  code: string
  name: string
  /** Package size as printed, to tell similar products apart. */
  size: string
  /** Quick look only. The real values come from the product page. */
  calories: number | null
}

type Fields = Record<string, unknown>
const isObject = (v: unknown): v is Fields => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Reads a number that may arrive as text. Anything else, or below zero, is "not known". */
function toNumber(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : Number.NaN
  return Number.isFinite(n) && n >= 0 ? n : null
}
const toText = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

function fullName(name: string, brands: unknown): string {
  const first = Array.isArray(brands) ? toText(brands[0]) : toText(brands).split(',')[0]!.trim()
  const brand = first.replace(/^[a-z]{2}:/, '').replace(/-/g, ' ')
  if (!brand || name.toLowerCase().includes(brand.toLowerCase())) return name
  return name ? `${name}, ${brand.replace(/(^|\s)\p{Ll}/gu, (c) => c.toUpperCase())}` : brand
}

/** Keeps words only, so nothing typed can be mistaken for search commands. */
export function cleanQuery(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}%]+/gu, ' ').trim()
}

export function readHits(json: unknown): PackagedHit[] {
  if (!isObject(json) || !Array.isArray(json.hits)) throw new OffError('Open Food Facts sent back something unexpected.')
  const hits = json.hits.filter(isObject).flatMap((hit): PackagedHit[] => {
    const code = toText(hit.code)
    const name = fullName(toText(hit.product_name), hit.brands)
    if (!/^\d+$/.test(code) || !name) return []
    const values = isObject(hit.nutriments) ? hit.nutriments : {}
    return [{ code, name, size: toText(hit.quantity), calories: toNumber(values['energy-kcal_100g']) }]
  })
  // Products with no values go last. Otherwise the best match stays first.
  return [...hits.filter((h) => h.calories !== null), ...hits.filter((h) => h.calories === null)]
}

const KEYS: Record<Exclude<Nutrient, 'calories'>, string> = { protein: 'proteins', fat: 'fat', carbs: 'carbohydrates' }

function readNutrients(nutrients: Fields, setSource?: unknown) {
  const per: Nutrients = { calories: null, protein: null, fat: null, carbs: null }
  const estimated: Nutrient[] = []
  const take = (nutrient: Nutrient, key: string, toUnit = 1) => {
    const item = nutrients[key]
    if (per[nutrient] !== null || !isObject(item) || item.modifier === '-') return
    const value = toNumber(item.value)
    if (value === null) return
    per[nutrient] = value * toUnit
    // "~" means about, "<" means less than. Neither is an exact label value.
    if (item.source === 'estimate' || setSource === 'estimate' || toText(item.modifier)) estimated.push(nutrient)
  }
  take('calories', 'energy-kcal')
  take('calories', 'energy-kj', 1 / 4.184)
  for (const [nutrient, key] of Object.entries(KEYS)) take(nutrient as Nutrient, key)
  return { per, estimated }
}

/** Turns a product page into a food. Values that aren't there stay "not known". */
export function readProduct(json: unknown, code: string): Food {
  const product = isObject(json) ? json.product : undefined
  if (!isObject(product)) throw new NotFoundError()
  const nutrition = isObject(product.nutrition) ? product.nutrition : {}
  const main = isObject(nutrition.aggregated_set) ? nutrition.aggregated_set : {}
  const unit = toText(product.serving_quantity_unit).toLowerCase()

  // A drink can have values per 100 g and per 100 ml. Use the kind that fits its serving size.
  let chosen = main
  if ((unit === 'g' || unit === 'ml') && main.per !== `100${unit}` && Array.isArray(nutrition.input_sets)) {
    const fits = nutrition.input_sets.filter(isObject).find(
      (set) =>
        set.per === `100${unit}` &&
        set.source !== 'estimate' &&
        set.preparation === main.preparation &&
        isObject(set.nutrients) &&
        readNutrients(set.nutrients).per.calories !== null,
    )
    if (fits) chosen = fits
  }
  const basis: Basis = chosen.per === '100ml' ? '100ml' : '100g'
  const known = chosen.per === '100g' || chosen.per === '100ml'
  const { per, estimated } = readNutrients(known && isObject(chosen.nutrients) ? chosen.nutrients : {}, chosen.source)

  const portions: Portion[] = []
  const addPortion = (name: string, quantity: unknown, quantityUnit: unknown) => {
    const grams = toNumber(quantity)
    if (grams && `100${toText(quantityUnit).toLowerCase()}` === basis) portions.push({ name, grams })
  }
  const serving = toText(product.serving_size)
  const plain = !serving || /^[\d.,]+\s*(g|ml)$/i.test(serving)
  addPortion(plain ? '1 serving' : `1 serving: ${serving}`, product.serving_quantity, unit)
  addPortion('Whole package', product.product_quantity, product.product_quantity_unit)

  const name = fullName(toText(product.product_name), product.brands) || `Product ${code}`
  return {
    id: `off:${code}`,
    source: 'off',
    name: chosen.preparation === 'prepared' ? `${name} (as prepared)` : name,
    basis,
    per,
    portions,
    ...(estimated.length > 0 && { estimated }),
    favourite: false,
    lastUsed: null,
  }
}

/**
 * Spots values that can't all be right, such as 3 calories with 70 g of carbs.
 * It never changes them. Alcohol, fibre and sweeteners can also set it off.
 */
export function looksWrong(food: Pick<Food, 'basis' | 'per'>): boolean {
  if (food.basis === 'serving' || NUTRIENTS.some((n) => food.per[n] === null)) return false
  const { calories, protein, fat, carbs } = food.per as Record<Nutrient, number>
  const expected = protein * 4 + fat * 9 + carbs * 4
  const gap = Math.abs(calories - expected)
  return calories > 930 || protein + fat + carbs > 110 || (gap > 60 && gap > 0.3 * Math.max(calories, expected))
}

async function getJson(url: string): Promise<unknown> {
  if (!navigator.onLine) throw new OffError('You’re offline. Packaged foods need a connection.')
  let response: Response
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) })
  } catch {
    throw new OffError('Couldn’t reach Open Food Facts. Check your connection and try again.')
  }
  if (response.status === 404) throw new NotFoundError()
  if (!response.ok) throw new OffError('Open Food Facts is busy right now. Try again in a minute.')
  try {
    return await response.json()
  } catch {
    throw new OffError('Open Food Facts sent back something unexpected. Try again in a minute.')
  }
}

const recentSearches: number[] = []
const searchCache = new Map<string, PackagedHit[]>()

export async function searchPackaged(text: string, everywhere: boolean): Promise<PackagedHit[]> {
  const words = cleanQuery(text)
  if (!words) return []
  const key = `${everywhere}:${words}`
  const cached = searchCache.get(key)
  if (cached) return cached

  const now = Date.now()
  while (recentSearches[0] !== undefined && now - recentSearches[0] > 60_000) recentSearches.shift()
  if (recentSearches.length >= SEARCHES_PER_MINUTE) {
    throw new OffError('That’s a lot of searches at once. Wait a minute, then try again.')
  }
  recentSearches.push(now)

  const params = new URLSearchParams({
    q: everywhere ? words : `${words} countries:"en:canada"`,
    langs: 'en,fr',
    page_size: '30',
    fields: 'code,product_name,brands,quantity,nutriments',
  })
  const hits = readHits(await getJson(`${SEARCH_URL}?${params}`))
  searchCache.set(key, hits)
  return hits
}

export async function getPackagedFood(code: string): Promise<Food> {
  const fields =
    'code,product_name,brands,serving_size,serving_quantity,serving_quantity_unit,product_quantity,product_quantity_unit,nutrition'
  return readProduct(await getJson(`${PRODUCT_URL}${encodeURIComponent(code)}.json?fields=${fields}`), code)
}
