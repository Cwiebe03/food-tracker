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
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    // The slash in "Fat / Lipides" is sometimes read as a 7 or a 1.
    .replace(/(fat|carboh[a-z]*|protein) ?[71] ?(?=lip|g[l1i]uc|prot)/g, '$1 / ')

const number = (text: string) => Number(text.replace(',', '.'))

/** Readings of one printed amount. More than one when a "g" may have been read as a 9. */
function readGrams(rest: string): { values: number[]; sure: boolean } | null {
  const found = /^[^\d<%]{0,14}?(?<![a-z.,])(\d+(?:[.,]\d+)?|o(?=\s*g))\s*(mg|m9|[gq¢](?![a-z])|%)?/.exec(rest)
  if (!found || /less|moins/.test(found[0])) return null
  const digits = found[1]!
  const unit = found[2]
  if (unit === '%' || unit?.startsWith('m')) return null
  if (/^0\d$/.test(digits)) return { values: [Number(digits) / 10], sure: true } // "0.5" without its point
  if (digits === 'o') return { values: [0], sure: true }
  if (unit) return { values: [number(digits)], sure: true }
  // "35 g" can be read as "3s g", so a digit that runs into a letter is only part of the number.
  if (/^[a-z]/.test(rest.slice(found[0].length))) return null
  // "6 g" is often read as "69", and "6 g" with a gap as "6 9".
  if (/^\s+9(?!\d)/.test(rest.slice(found[0].trimEnd().length))) return { values: [number(digits)], sure: true }
  if (/\d9$/.test(digits)) return { values: [number(digits.slice(0, -1)), number(digits)], sure: false }
  return { values: [number(digits)], sure: false }
}

/** Small amounts of fat are printed in halves, and the point is easily lost: "2.5 g" is read as 25. */
const withLostPoint = (fat: number) => ([15, 25, 35, 45].includes(fat) ? [fat, fat / 10] : [fat])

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
  const found = sure.length > 0 ? sure : unsure.flat()
  return [...new Set(macro === 'fat' ? found.flatMap(withLostPoint) : found)]
}

/** Canadian and American labels round calories to 5 up to 50, then to 10. Anything else was misread. */
const isRounded = (calories: number) => calories < 5 || calories % (calories <= 50 ? 5 : 10) === 0

function findCalories(lines: string[]): number[] {
  const found = new Set<number>()
  for (const line of lines) {
    if (/2[,. ]?000/.test(line) || /from fat|des lipides/.test(line)) continue // the footnote
    const energy = /(\d{1,4})\s*kcal/.exec(line)
    const read = energy ?? /ca[l1i]or[il1]es?(?![a-z])[^\d%]{0,14}?(?<![\d.,])(\d{1,4}|o(?![a-z]))(?![\d.,]*\d)/.exec(line)
    const value = read && (read[1] === 'o' ? 0 : Number(read[1]))
    if (value !== null && (energy || isRounded(value))) found.add(value)
  }
  return [...found]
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

const namesServing = (line: string) => /(?<![a-z])(p[eo]r|pour|par|portion|serving size)(?![a-z])/.test(line)

/** Serving sizes whose unit is lost where the package curves away: "1 roll (35". */
function findBareSizes(lines: string[]): number[] {
  return lines.filter(namesServing).flatMap((line) => {
    const size = /\(\s*(\d{2,3})(?![\d.,])/.exec(line)
    return size ? [Number(size[1])] : []
  })
}

function findServings(lines: string[]): LabelServing[] {
  const named = lines.filter(namesServing)
  // "Per" is sometimes lost in glare, so then look for a household measure.
  const servings = readServings(named)
  return servings.length > 0 ? servings : readServings(lines.filter((line) => /cups?|tasses?|tbsp|slices?|tranches?|bars?|barres?|pieces?/.test(line)))
}

function readServings(lines: string[]): LabelServing[] {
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
  return [...found.values()]
}

const energyOf = (m: Record<Macro, number>) => m.protein * 4 + m.fat * 9 + m.carbs * 4

/** Allows for rounding on the label, and for fibre and sugar alcohols. */
const margin = (calories: number) => Math.max(12, calories * 0.1)
const fits = (calories: number, energy: number, light: number) =>
  energy >= calories - margin(calories) && energy - light * 4 <= calories + margin(calories)

/** Words printed on every label, in English or French. */
const LABEL_WORDS = /calor|(?<![a-z])fat(?![a-z])|lipide|satur|carbohy|glucide|fib(?:re|er)|sugar|sucre|prot[e3]in|cholest|sodium|potass|calcium|nutriti/g

/** The different label words in some text. Few or none means the label is sideways or unreadable. */
export const labelWords = (text: string) => new Set(plain(text).match(LABEL_WORDS))

/** Whether all four values' names were found, so the photo must be the right way round. */
export function isRightWayRound(words: Set<string>): boolean {
  const has = (...names: string[]) => names.some((name) => words.has(name))
  return has('calor') && has('fat', 'lipide') && has('carbohy', 'glucide') && has('protein', 'prot3in')
}

/** Everything one look at a photo may have found, before deciding what's right. */
export interface Look {
  servings: LabelServing[]
  bareSizes: number[]
  calories: number[]
  macros: Record<Macro, number[]>
  light: number
}

/** Finds the possible values in the text read from a Canadian or American nutrition label. */
export function lookAtText(text: string): Look {
  const lines = plain(text).split('\n')
  return {
    servings: findServings(lines),
    bareSizes: [...new Set(findBareSizes(lines))],
    calories: findCalories(lines),
    macros: Object.fromEntries(MACROS.map((m) => [m, findMacro(lines, m)])) as Record<Macro, number[]>,
    light: findLight(lines),
  }
}

/** How many looks found each value. */
function count<T>(looks: T[][]): Map<T, number> {
  const votes = new Map<T, number>()
  for (const values of looks) for (const value of values) votes.set(value, (votes.get(value) ?? 0) + 1)
  return votes
}

/** The value found most often, or null when there's a tie. */
function winner<T>(votes: Map<T, number>): T | null {
  const most = Math.max(...votes.values())
  const best = [...votes].filter(([, n]) => n === most)
  return best.length === 1 ? best[0]![0] : null
}

/**
 * Decides what a label says from one or more looks at it. Looks that disagree are settled by which
 * numbers match the calories, then by how often each was found. Whatever stays unclear is left blank.
 */
export function settle(looks: Look[]): LabelReading {
  const servings = count(looks.map((look) => look.servings.map((s) => `${s.size} ${s.unit}`)))
  const parse = (text: string): LabelServing => {
    const [size, unit] = text.split(' ')
    return { size: Number(size), unit: unit as LabelServing['unit'] }
  }
  const light = winner(count(looks.map((look) => (look.light > 0 ? [look.light] : [])))) ?? 0
  const calories = count(looks.map((look) => look.calories))
  const highest = calories.size > 0 ? Math.max(...calories.keys()) : null

  // Drop amounts that can't be right, because they have more energy than the label says.
  const options = {} as Record<Macro, Map<number, number>>
  for (const macro of MACROS) {
    const energy = (value: number) => value * (macro === 'fat' ? 9 : 4) - (macro === 'carbs' ? light * 4 : 0)
    options[macro] = count(
      looks.map((look) =>
        look.macros[macro].filter((v) => v <= 300 && (highest === null || energy(v) <= highest * 1.3 + 20)),
      ),
    )
  }

  // Values that match the calories together, keeping the ones found most often.
  let most = 0
  let good: Nutrients[] = []
  for (const [cal, a] of calories)
    for (const [protein, b] of options.protein)
      for (const [fat, c] of options.fat)
        for (const [carbs, d] of options.carbs) {
          if (a + b + c + d < most || !fits(cal, energyOf({ protein, fat, carbs }), light)) continue
          if (a + b + c + d > most) good = []
          most = a + b + c + d
          good.push({ calories: cal, protein, fat, carbs })
        }

  // Without that check, an amount heavier than the serving can't be right either.
  const sizes = [...servings.keys()].map(parse)
  const heaviest = good.length === 0 && sizes.length > 0 && sizes.every((s) => s.unit === 'g')
    ? Math.max(...sizes.map((s) => s.size))
    : Infinity

  const only = (values: Iterable<number>, limit = Infinity) => {
    const all = [...new Set(values)]
    return all.length === 1 && all[0]! <= limit ? all[0]! : null
  }
  // Numbers the calories can't confirm must be found in two looks, not just one.
  const confirmed = (votes: Map<number, number>, limit?: number) => {
    const value = only(votes.keys(), limit)
    return value !== null && votes.get(value)! >= Math.min(2, looks.length) ? value : null
  }
  const per = {} as Nutrients
  for (const n of NUTRIENTS) {
    per[n] =
      good.length > 0 ? only(good.map((g) => g[n]!))
      : n === 'calories' ? confirmed(calories)
      : confirmed(options[n], heaviest)
  }

  // A serving can't weigh less than what's in it.
  const weight = (per.protein ?? 0) + (per.fat ?? 0) + (per.carbs ?? 0)
  const possible = new Map([...servings].filter(([text]) => parse(text).unit === 'ml' || parse(text).size >= weight - 2))
  let serving = possible.size > 0 ? winner(possible) : null
  if (possible.size === 0 && good.length > 0) {
    // Found twice without its unit, and mostly protein, fat and carbs: that's grams of a solid food.
    const bare = count(looks.map((look) => look.bareSizes.filter((size) => size >= weight - 2 && size <= weight * 2.5)))
    const size = bare.size > 0 ? winner(bare) : null
    if (size !== null && bare.get(size)! >= 2) serving = `${size} g`
  }
  return dropDoubtful({ serving: serving === null ? null : parse(serving), per, light })
}

/** Reads the text found in a photo of a nutrition label. */
export const readLabelText = (text: string) => settle([lookAtText(text)])

/** Whether every value is known and the calories agree with the protein, fat and carbs. */
export function addsUp({ calories, protein, fat, carbs }: Nutrients, light = 0): boolean | null {
  if (calories === null || protein === null || fat === null || carbs === null) return null
  return fits(calories, energyOf({ protein, fat, carbs }), light)
}

/**
 * Blanks whatever could be behind too much energy for the calories, such as "1.5 g" read as 15.
 * The owner types those in from the label.
 */
function dropDoubtful(reading: LabelReading): LabelReading {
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
