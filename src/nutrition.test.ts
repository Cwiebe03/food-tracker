import { describe, expect, it } from 'vitest'
import { caloriesFromMacros, entryNutrients, parseNumber, remaining, sumEntries } from './nutrition'

const per = { calories: 200, protein: 20, fat: 5, carbs: 10 }

describe('entryNutrients', () => {
  it('multiplies by servings', () => {
    expect(entryNutrients({ basis: 'serving', amount: 1.5, per })).toEqual({
      calories: 300, protein: 30, fat: 7.5, carbs: 15,
    })
  })
  it('scales per-100 g values by grams', () => {
    expect(entryNutrients({ basis: '100g', amount: 250, per })).toEqual({
      calories: 500, protein: 50, fat: 12.5, carbs: 25,
    })
  })
  it('keeps unknown values unknown', () => {
    const result = entryNutrients({ basis: 'serving', amount: 2, per: { ...per, fat: null } })
    expect(result.fat).toBeNull()
  })
})

describe('sumEntries', () => {
  it('is zero for an empty day', () => {
    expect(sumEntries([]).calories).toEqual({ eaten: 0, missing: 0 })
  })
  it('adds servings and grams together', () => {
    const totals = sumEntries([
      { basis: 'serving', amount: 1, per },
      { basis: '100g', amount: 50, per },
    ])
    expect(totals.calories).toEqual({ eaten: 300, missing: 0 })
    expect(totals.protein).toEqual({ eaten: 30, missing: 0 })
  })
  it('counts missing values, but not real zeros', () => {
    const totals = sumEntries([
      { basis: 'serving', amount: 1, per: { ...per, carbs: null, fat: 0 } },
      { basis: 'serving', amount: 1, per },
    ])
    expect(totals.carbs).toEqual({ eaten: 10, missing: 1 })
    expect(totals.fat).toEqual({ eaten: 5, missing: 0 })
  })
})

describe('remaining', () => {
  it('shows what is left', () => expect(remaining(2000, 750.4)).toEqual({ amount: 1250, over: false }))
  it('shows how far over', () => expect(remaining(2000, 2120)).toEqual({ amount: 120, over: true }))
  it('is not over when exactly on target', () => expect(remaining(100, 100)).toEqual({ amount: 0, over: false }))
  it('rounds the total, not each food', () => {
    const third = { basis: 'serving' as const, amount: 1, per: { ...per, calories: 33.4 } }
    expect(remaining(200, sumEntries([third, third, third]).calories.eaten).amount).toBe(100)
  })
})

it('estimates calories from macros', () => {
  expect(caloriesFromMacros({ protein: 100, fat: 50, carbs: 200 })).toBe(1650)
})

describe('parseNumber', () => {
  it.each([['12', 12], ['12.5', 12.5], ['12,5', 12.5], ['.5', 0.5], ['5.', 5], [' 0 ', 0]])('reads %j', (text, n) => {
    expect(parseNumber(text)).toBe(n)
  })
  it.each(['', '-5', '1,234.5', 'abc', '.', '1e3'])('rejects %j', (text) => {
    expect(parseNumber(text)).toBeNull()
  })
})
