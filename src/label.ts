import type { Food } from './foods'
import { type Nutrient, NUTRIENTS, type Nutrients } from './nutrition'

export interface LabelServing {
  size: number
  unit: 'g' | 'ml'
}

/** What was read from a label photo. null means it couldn't be read for certain, never zero. */
export interface LabelReading {
  serving: LabelServing | null
  per: Nutrients
  /** Grams of fibre and sugar alcohols, which have fewer calories than other carbs. */
  light: number
}

type Macro = Exclude<Nutrient, 'calories'>
const MACROS: Macro[] = ['protein', 'fat', 'carbs']

const WORDS: Record<Macro, RegExp> = {
  protein: /prot[e3][il1]n[a-z]*/g,
  fat: /(?<![a-z])(?:fat|lipides?)(?![a-z])/g,
  carbs: /(?:carboh[a-z]*|g[l1i]uc[il1]des?)/g,
}
/** Lines that mention fat without being the fat line. */
const OTHER_FATS = /satur|trans|poly|mono|omega|from fat|des lipides/

const plain = (text: string) =>
  text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

const number = (text: string) => Number(text.replace(',', '.'))

/** Readings of one printed amount. More than one when a "g" may have been read as a 9. */
function readGrams(rest: string): { values: number[]; sure: boolean } | null {
  const found = /^[^\d<%]{0,14}?(?<![a-z.,])(\d+(?:[.,]\d+)?|o(?=\s*g))\s*(mg|m9|[gq¢](?![a-z])|%)?/.exec(rest)
  if (!found || /less|moins/.test(found[0])) return null
  const digits = found[1]!
  const unit = found[2]
  if (unit === '%' || unit?.startsWith('m')) return null
  if (digits === 'o') return { values: [0], sure: true }
  if (unit) return { values: [number(digits)], sure: true }
  // "6 g" is often read as "69", and "6 g" with a gap as "6 9".
  if (/^\s+9(?!\d)/.test(rest.slice(found[0].trimEnd().length))) return { values: [number(digits)], sure: true }
  if (/\d9$/.test(digits)) return { values: [number(digits.slice(0, -1)), number(digits)], sure: false }
  return { values: [number(digits)], sure: false }
}

function findMacro(lines: string[], macro: Macro): number[] {
  const sure: number[] = []
  const unsure: number[][] = []
  for (const line of lines) {
    const words = [...line.matchAll(WORDS[macro])]
    for (const word of words) {
      const before = line.slice(0, word.index)
      if (macro === 'fat' && OTHER_FATS.test(before.slice(-24) + word[0])) continue
      const read = readGrams(line.slice(word.index + word[0].length))
      if (read?.sure) sure.push(...read.values)
      else if (read) unsure.push(read.values)
    }
  }
  // English and French copies of a label should agree. All the options go forward if they don't.
  return [...new Set(sure.length > 0 ? sure : unsure.flat())]
}

function findCalories(lines: string[]): number | null {
  const found = new Set<number>()
  for (const line of lines) {
    if (/2[,. ]?000/.test(line) || /from fat|des lipides/.test(line)) continue // the footnote
    const energy = /(\d{1,4})\s*kcal/.exec(line)
    const read = energy ?? /ca[l1i]or[il1]es?(?![a-z])[^\d%]{0,14}?(?<![\d.,])(\d{1,4}|o(?![a-z]))(?![\d.,]*\d)/.exec(line)
    if (read) found.add(read[1] === 'o' ? 0 : Number(read[1]))
  }
  return found.size === 1 ? [...found][0]! : null
}

/** Fibre and sugar alcohols. Leaving them out only makes the calorie check stricter. */
function findLight(lines: string[]): number {
  let total = 0
  for (const words of [/(?<!soluble )fib(?:re|er)s?(?! solub)/, /sugar alcohols?|polyalcools?|erythritol|maltitol|allulose/]) {
    for (const line of lines) {
      const word = words.exec(line)
      const read = word && readGrams(line.slice(word.index).replace(/^[^\d]*/, ''))
      if (!read) continue
      total += read.values[0]!
      break
    }
  }
  return total
}

function findServing(lines: string[]): LabelServing | null {
  const named = lines.filter((line) => /(?<![a-z])(per|pour|par|portion|serving size)(?![a-z])/.test(line))
  // "Per" is sometimes lost in glare, so then look for a household measure.
  return readServing(named) ?? readServing(lines.filter((line) => /cups?|tasses?|tbsp|slices?|tranches?|bars?|barres?|pieces?/.test(line)))
}

function readServing(lines: string[]): LabelServing | null {
  const found = new Map<string, LabelServing>()
  for (const line of lines) {
    if (/servings? per|portions? par|contenant|container/.test(line)) continue
    // The weight is in brackets after the household measure, or alone as in "per 100 g".
    const amount =
      /\(\s*(\d+(?:[.,]\d+)?)\s*(ml|m1|g|q|(?<=\s)9)\s*[)\]|}]?/.exec(line) ??
      /(\d+(?:[.,]\d+)?)\s*(ml|g)(?![a-z])/.exec(line)
    if (!amount) continue
    const size = number(amount[1]!)
    const unit = amount[2]!.startsWith('m') ? 'ml' : 'g'
    if (size > 0 && size <= 1000) found.set(`${size}${unit}`, { size, unit })
  }
  return found.size === 1 ? [...found.values()][0]! : null
}

const energyOf = (m: Record<Macro, number>) => m.protein * 4 + m.fat * 9 + m.carbs * 4

/** Allows for rounding on the label, and for fibre and sugar alcohols. */
const margin = (calories: number) => Math.max(15, calories * 0.15)
const fits = (calories: number, energy: number, light: number) =>
  energy >= calories - margin(calories) && energy - light * 4 <= calories + margin(calories)

/** Reads the text found in a photo of a Canadian or American nutrition label. */
export function readLabelText(text: string): LabelReading {
  const lines = plain(text).split('\n')
  const calories = findCalories(lines)
  const serving = findServing(lines)
  const light = findLight(lines)
  const options = Object.fromEntries(MACROS.map((m) => [m, findMacro(lines, m)])) as Record<Macro, number[]>

  // Drop amounts that can't be right: heavier than the serving, or with more energy than the label says.
  for (const macro of MACROS) {
    const each = macro === 'fat' ? 9 : 4
    options[macro] = options[macro].filter(
      (value) =>
        value <= (serving?.unit === 'g' ? serving.size : 300) &&
        (calories === null || value * each - (macro === 'carbs' ? light * 4 : 0) <= calories * 1.3 + 20),
    )
  }

  const per: Nutrients = { calories, protein: null, fat: null, carbs: null }
  for (const macro of MACROS) if (options[macro].length === 1) per[macro] = options[macro][0]!

  // When something could be read two ways, the calories may settle it. A guess is never used.
  if (calories !== null && MACROS.every((m) => options[m].length > 0) && MACROS.some((m) => options[m].length > 1)) {
    const good: Record<Macro, number>[] = []
    for (const protein of options.protein)
      for (const fat of options.fat)
        for (const carbs of options.carbs)
          if (fits(calories, energyOf({ protein, fat, carbs }), light)) good.push({ protein, fat, carbs })
    for (const macro of MACROS) {
      const values = new Set(good.map((g) => g[macro]))
      if (values.size === 1) per[macro] = [...values][0]!
    }
  }
  return { serving, per, light }
}

/** Whether every value is known and the calories agree with the protein, fat and carbs. */
export function addsUp({ calories, protein, fat, carbs }: Nutrients, light = 0): boolean | null {
  if (calories === null || protein === null || fat === null || carbs === null) return null
  return fits(calories, energyOf({ protein, fat, carbs }), light)
}

/**
 * Blanks whatever could be behind too much energy for the calories, such as "1.5 g" read as 15.
 * The owner types those in from the label.
 */
export function dropDoubtful(reading: LabelReading): LabelReading {
  const { per, light } = reading
  if (per.calories === null) return reading
  const calories = per.calories
  const energy = energyOf({ protein: per.protein ?? 0, fat: per.fat ?? 0, carbs: per.carbs ?? 0 }) - light * 4
  if (energy <= calories + margin(calories)) return reading
  const next = { ...per, calories: null as number | null }
  for (const macro of MACROS) {
    if (energy - (per[macro] ?? 0) * (macro === 'fat' ? 9 : 4) <= calories + margin(calories)) next[macro] = null
  }
  return { ...reading, per: next }
}

/**
 * Combines two readings of the same photo. A gap in one is filled from the other,
 * but if they disagree the value is left for the owner to type in.
 */
export function combineReadings(a: LabelReading, b: LabelReading): LabelReading {
  const agree = <T>(x: T | null, y: T | null, same: (x: T, y: T) => boolean) =>
    x === null ? y : y === null || same(x, y) ? x : null
  const per = {} as Nutrients
  for (const n of NUTRIENTS) per[n] = agree(a.per[n], b.per[n], (x, y) => x === y)
  const serving = agree(a.serving, b.serving, (x, y) => x.size === y.size && x.unit === y.unit)
  return { serving, per, light: Math.max(a.light, b.light) }
}

/** Makes a saved food from label values. With a serving size, it can be logged in grams or servings. */
export function labelFood(id: string, name: string, serving: LabelServing | null, per: Nutrients): Food {
  const base = { id, source: 'manual' as const, name, favourite: false, lastUsed: null }
  if (!serving) return { ...base, basis: 'serving', per, portions: [] }
  const scale = (value: number | null) =>
    value === null ? null : Number(((value * 100) / serving.size).toFixed(2))
  return {
    ...base,
    basis: serving.unit === 'g' ? '100g' : '100ml',
    per: { calories: scale(per.calories), protein: scale(per.protein), fat: scale(per.fat), carbs: scale(per.carbs) },
    portions: [{ name: SERVING_PORTION, grams: serving.size }],
  }
}
export const SERVING_PORTION = '1 serving'
