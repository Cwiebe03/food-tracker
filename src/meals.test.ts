import { describe, expect, it } from 'vitest'
import { type Food, makeEntry } from './foods'
import { itemCount, type Meal, mealEntries, mealsAfterCorrection, sortMeals, toItem, withCount } from './meals'
import { sumEntries } from './nutrition'

const egg: Food = {
  id: 'cnf:1', source: 'cnf', name: 'Egg', basis: '100g', per: { calories: 150, protein: 12, fat: 10, carbs: 1 },
  portions: [{ name: '1 large egg', grams: 50 }], favourite: false, lastUsed: null,
}
const when = { id: 'e', day: '2026-06-10', loggedAt: 1 }
const twoEggs = toItem(makeEntry(egg, { amount: 2, portion: '1 large egg' }, when))
const toast = toItem({
  ...when, name: 'Toast', basis: 'serving', amount: 1, source: 'manual', per: { calories: 100, protein: null, fat: 1, carbs: 20 },
})
const meal: Meal = { id: 'm', name: 'Breakfast', items: [twoEggs, toast], lastUsed: null }

describe('saved meals', () => {
  it('logs every food on the chosen day, in order, with its own id', () => {
    let n = 0
    const entries = mealEntries(meal, '2026-06-12', 500, () => `id${n++}`)
    expect(entries.map((e) => [e.id, e.day, e.loggedAt, e.name])).toEqual([
      ['id0', '2026-06-12', 500, 'Egg'], ['id1', '2026-06-12', 501, 'Toast'],
    ])
    expect(entries[0]).toMatchObject({ foodId: 'cnf:1', source: 'cnf', portion: { count: 2 } })
  })
  it('adds up, keeping missing values missing', () => {
    const totals = sumEntries(meal.items)
    expect(totals.calories).toEqual({ eaten: 250, missing: 0 })
    expect(totals.protein).toEqual({ eaten: 12, missing: 1 })
  })
  it('changes amounts by portion or by plain number', () => {
    const three = withCount(twoEggs, 3)
    expect([itemCount(three), three.amount]).toEqual([3, 150])
    expect(withCount(toast, 2).amount).toBe(2)
  })
  it('puts the last used first', () => {
    const list = [{ ...meal, id: 'b', name: 'B' }, { ...meal, id: 'a', name: 'A' }, { ...meal, id: 'used', lastUsed: 5 }]
    expect(sortMeals(list).map((m) => m.id)).toEqual(['used', 'a', 'b'])
  })
})

describe('mealsAfterCorrection', () => {
  const fixed: Food = { ...egg, correction: { name: 'My egg', per: { ...egg.per, calories: 140 } } }
  it('updates meals that use the food', () => {
    const [changed] = mealsAfterCorrection([meal, { ...meal, id: 'other', items: [toast] }], egg, fixed)
    expect(changed!.id).toBe('m')
    expect(changed!.items[0]).toMatchObject({ name: 'My egg', source: 'cnf-corrected', amount: 100, per: { calories: 140 } })
    expect(changed!.items[1]).toEqual(toast)
    expect(mealsAfterCorrection([changed!], fixed, egg)[0]!.items[0]).toEqual(twoEggs)
  })
  it('leaves items changed by hand alone', () => {
    const own = { ...meal, items: [{ ...twoEggs, per: { ...egg.per, calories: 155 } }] }
    expect(mealsAfterCorrection([own], egg, fixed)).toEqual([])
  })
  it('does nothing for a new star', () => expect(mealsAfterCorrection([meal], egg, { ...egg, favourite: true })).toEqual([]))
})
