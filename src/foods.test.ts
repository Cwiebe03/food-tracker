import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { applyEdit } from './FoodForm'
import { type CnfFile, findSameFood, type Food, makeEntry, readCnf, splitSaved } from './foods'
import { entryNutrients } from './nutrition'
import { searchFoods } from './search'

const cnf = readCnf(JSON.parse(readFileSync('public/data/cnf-2026.json', 'utf8')) as CnfFile)
const byCode = (code: number) => cnf.find((i) => i.food.id === `cnf:${code}`)!.food
const when = { id: 'e', day: '2026-06-10', loggedAt: 1 }
const own = (change: Partial<Food>): Food => ({
  id: 'my:1', source: 'manual', name: 'Shake', basis: 'serving', portions: [], favourite: false, lastUsed: null,
  per: { calories: 160, protein: 30, fat: null, carbs: 4 }, ...change,
})

describe('Health Canada foods', () => {
  it('has the whole 2026 list', () => expect(cnf).toHaveLength(5993))
  it('matches the published values', () => {
    expect(byCode(2943).per).toEqual({ calories: 43, protein: 0.46, fat: 0, carbs: 3.55 })
  })
  it('works out a can of regular beer', () => {
    const entry = makeEntry(byCode(2943), { amount: 1, portion: '1 can (355 ml)' }, when)
    expect(entry.amount).toBeCloseTo(356.561)
    expect(entryNutrients(entry).carbs).toBeCloseTo(12.66, 2)
  })
})

describe('makeEntry', () => {
  it('uses plain grams', () => {
    const entry = makeEntry(byCode(2943), { amount: 200, portion: null }, when)
    expect(entry).toMatchObject({ amount: 200, source: 'cnf', foodId: 'cnf:2943' })
    expect(entry.portion).toBeUndefined()
    expect(entryNutrients(entry).calories).toBe(86)
  })
  it('uses corrected values and says so, leaving the official ones alone', () => {
    const food: Food = { ...byCode(2943), correction: { name: 'My beer', per: { calories: 50, protein: 0, fat: 0, carbs: 4 } } }
    expect(makeEntry(food, { amount: 100, portion: null }, when)).toMatchObject({
      name: 'My beer', source: 'cnf-corrected', per: { calories: 50 },
    })
    expect(food.per.calories).toBe(43)
  })
})

describe('searchFoods', () => {
  const top = (query: string, n = 5) => searchFoods(query, [], cnf).foods.slice(0, n).map((f) => f.name)
  it('finds everyday foods near the top', () => {
    expect(top('banana')[0]).toMatch(/^Banana/)
    expect(top('eggs', 3).join('\n')).toMatch(/^Egg, chicken/m)
    expect(top('chicken breast').every((name) => /chicken/i.test(name) && /breast/i.test(name))).toBe(true)
    expect(top('white rice')[0]).toMatch(/rice.*white/i)
    expect(top('strawberry')[0]).toMatch(/^Strawberr/)
    expect(top('potatoes')[0]).toMatch(/^Potato/)
  })
  it('needs every word to match, in any order', () => {
    expect(top('breast chicken')).toEqual(expect.arrayContaining(top('chicken breast', 1)))
    expect(searchFoods('chicken zzzz', [], cnf).foods).toEqual([])
  })
  it('ignores accents, capitals and blank searches', () => {
    expect(top('BÉEF')).toEqual(top('beef'))
    expect(searchFoods('  ', [], cnf).foods).toEqual([])
  })
  it('puts saved foods first, once each, with corrections', () => {
    const beer: Food = { ...byCode(2943), lastUsed: 1, correction: { name: 'House lager', per: byCode(2943).per } }
    const { foods } = searchFoods('beer', [beer], cnf)
    expect(foods[0]).toBe(beer)
    expect(foods.filter((f) => f.id === beer.id)).toHaveLength(1)
    expect(searchFoods('house lager', [beer], cnf).foods).toEqual([beer])
  })
  it('says when there are more', () => expect(searchFoods('beef', [], cnf)).toMatchObject({ more: true }))
})

describe('saved foods', () => {
  it('lists favourites by name and recents by last use, without repeats', () => {
    const { favourites, recents } = splitSaved([
      own({ id: '1', name: 'Yogurt', favourite: true, lastUsed: 9 }), own({ id: '2', name: 'Apple', favourite: true }),
      own({ id: '3', lastUsed: 1 }), own({ id: '4', lastUsed: 2 }), own({ id: '5' }),
    ])
    expect(favourites.map((f) => f.id)).toEqual(['2', '1'])
    expect(recents.map((f) => f.id)).toEqual(['4', '3'])
  })
  it('reuses a typed-in food only when the values match too', () => {
    expect(findSameFood([own({})], { ...own({}), name: 'shake' })?.id).toBe('my:1')
    expect(findSameFood([own({})], { ...own({}), per: { ...own({}).per, fat: 0 } })).toBeUndefined()
  })
})

describe('editing a diary entry', () => {
  const entry = makeEntry(byCode(2943), { amount: 1, portion: '1 can (355 ml)' }, when)
  const same = { name: entry.name, basis: entry.basis, per: entry.per, amount: 356.561 }
  it('changes nothing when nothing was changed', () => expect(applyEdit(entry, same)).toEqual(entry))
  it('drops the portion name when the grams change', () => {
    const edited = applyEdit(entry, { ...same, amount: 200 })
    expect(edited).toMatchObject({ amount: 200, source: 'cnf' })
    expect(edited.portion).toBeUndefined()
  })
  it('no longer claims to be Health Canada’s own value once changed', () => {
    expect(applyEdit(entry, { ...same, per: { ...entry.per, carbs: 9 } }).source).toBe('cnf-corrected')
  })
})
