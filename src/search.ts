import { type CnfItem, type Food, foodName } from './foods'

export const RESULT_LIMIT = 50

/** Lower case, no accents, words only. */
export function toWords(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^a-z0-9%]+/)
    .filter(Boolean)
}

/** Lets "eggs" find "egg" and "strawberry" find "strawberries". */
function forms(word: string): string[] {
  const list = [word]
  if (word.length > 3) {
    if (word.endsWith('ies')) list.push(`${word.slice(0, -3)}y`)
    else if (word.endsWith('es')) list.push(word.slice(0, -2), word.slice(0, -1))
    else if (word.endsWith('s') && !word.endsWith('ss')) list.push(word.slice(0, -1))
    else if (word.endsWith('y')) list.push(`${word.slice(0, -1)}ies`)
  }
  return list
}

/** Lower is better. null means no match. Earlier and whole-word matches come first. */
function matchWord(typed: string[], words: string[]): number | null {
  let best: number | null = null
  words.forEach((word, position) => {
    if (!typed.some((form) => word.startsWith(form))) return
    const whole = forms(word).some((form) => typed.includes(form))
    const score = Math.min(position, 12) + (whole ? 0 : 6)
    if (best === null || score < best) best = score
  })
  return best
}

/** Lists the plain food before products made from it, unless one of these words is typed. */
const LESS_LIKELY = new Set(
  `dried dry dehydrated powder powdered instant mix unprepared substitute imitation meatless flour leaves leaf
  sandwich pie cookie cake candies cereal sauce soup gravy salad stuffing dessert snack snacks roll rolls bits
  tenders patty breaded giblets heart liver gizzard skin yolk canned condensed whitener sheep goat
  human buttermilk spanish benedict salisbury dinner entree flavour flavoured sulphured
  corn plant chinese bannock beverage bran smoked sausage luncheon spread oil
  custard mammy rose sugar strudel duck goose quail`.split(/\s+/),
)
const MORE_LIKELY = new Set('chicken raw cooked roasted boiled broiled baked fluid brewed white whole plain'.split(' '))

export function score(typed: string[][], name: string[], otherNames: string[] = []): number | null {
  let total = name.length * 0.2 // plainer foods have shorter names
  for (const word of name) {
    if (typed.some((t) => t.includes(word))) continue
    if (LESS_LIKELY.has(word)) total += 4
    else if (MORE_LIKELY.has(word)) total -= 1
  }
  for (const word of typed) {
    const inName = matchWord(word, name)
    const inOther = matchWord(word, otherNames)
    if (inName === null && inOther === null) return null
    total += Math.min(inName ?? Infinity, (inOther ?? Infinity) + 4)
  }
  return total
}

const wordCache = new WeakMap<CnfItem, { name: string[]; other: string[] }>()

function wordsOf(item: CnfItem) {
  let words = wordCache.get(item)
  if (!words) {
    words = { name: toWords(item.food.name), other: toWords(item.otherNames) }
    wordCache.set(item, words)
  }
  return words
}

/** Searches saved foods and the Health Canada list together. Saved foods come first. */
export function searchFoods(query: string, saved: Food[], cnf: CnfItem[]): { foods: Food[]; more: boolean } {
  const typed = toWords(query).map(forms)
  if (typed.length === 0) return { foods: [], more: false }
  const savedById = new Map(saved.map((food) => [food.id, food]))
  const found = new Map<string, { food: Food; score: number }>()

  for (const food of saved) {
    const result = score(typed, toWords(foodName(food)))
    if (result !== null) found.set(food.id, { food, score: result - 100 })
  }
  for (const item of cnf) {
    if (found.has(item.food.id)) continue
    const words = wordsOf(item)
    const result = score(typed, words.name, words.other)
    if (result === null) continue
    const own = savedById.get(item.food.id)
    found.set(item.food.id, { food: own ?? item.food, score: result + (item.babyFood ? 20 : 0) - (own ? 100 : 0) })
  }
  const sorted = [...found.values()].sort((a, b) => a.score - b.score)
  return { foods: sorted.slice(0, RESULT_LIMIT).map((r) => r.food), more: sorted.length > RESULT_LIMIT }
}
