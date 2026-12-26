import { describe, expect, it } from 'vitest'
import { applyEdit } from './FoodForm'
import { makeEntry } from './foods'
import { entryNutrients } from './nutrition'
import { cleanQuery, looksWrong, OffError, readHits, readProduct } from './off'

const n = (value: number, more = {}) => ({ value, unit: 'g', source: 'packaging', ...more })
const nutrients = { 'energy-kcal': n(68.5714285714286), proteins: n(9.71428571428571), fat: n(1.71428571428571), carbohydrates: n(4) }
const product = (change: object, set: object = {}, inputs: object[] = []) => ({
  product: {
    product_name: 'Oikos', brands: 'Danone', serving_size: '175 g', serving_quantity: 175, serving_quantity_unit: 'g',
    nutrition: { aggregated_set: { per: '100g', preparation: 'as_sold', nutrients, ...set }, input_sets: inputs },
    ...change,
  },
})
const when = { id: 'e', day: '2026-06-10', loggedAt: 1 }

describe('readProduct', () => {
  it('reads label values and gets one serving right', () => {
    const food = readProduct(product({}), '0056800552492')
    expect(food).toMatchObject({ id: 'off:0056800552492', source: 'off', name: 'Oikos, Danone', basis: '100g' })
    expect(food.estimated).toBeUndefined()
    const eaten = entryNutrients(makeEntry(food, { amount: 1, portion: '1 serving' }, when))
    expect(eaten.calories).toBeCloseTo(120)
    expect(eaten.protein).toBeCloseTo(17)
  })
  it('leaves everything unknown when there is no nutrition data', () => {
    const food = readProduct(product({ nutrition: undefined, serving_quantity: undefined }), '1')
    expect(food.per).toEqual({ calories: null, protein: null, fat: null, carbs: null })
    expect(food.portions).toEqual([])
  })
  it('keeps a real zero apart from a missing value', () => {
    const { per } = readProduct(product({}, { nutrients: { ...nutrients, fat: n(0), carbohydrates: undefined } }), '1')
    expect(per).toMatchObject({ fat: 0, carbs: null })
  })
  it('marks estimates, and carries the mark to the diary until corrected', () => {
    const food = readProduct(product({}, { nutrients: { ...nutrients, fat: n(1, { source: 'estimate', modifier: '~' }) } }), '1')
    expect(food.estimated).toEqual(['fat'])
    const entry = makeEntry(food, { amount: 100, portion: null }, when)
    expect(entry.estimated).toEqual(['fat'])
    const fixed = applyEdit(entry, { name: entry.name, basis: '100g', amount: 100, per: { ...entry.per, fat: 2 } })
    expect(fixed.source).toBe('off-corrected')
    expect(fixed.estimated).toBeUndefined()
    expect(makeEntry({ ...food, correction: { name: 'x', per: food.per } }, { amount: 1, portion: null }, when)).toMatchObject({ source: 'off-corrected' })
  })
  it('measures drinks in ml', () => {
    const food = readProduct(product({ serving_size: '1 bottle (325 ml)', serving_quantity: '325', serving_quantity_unit: 'ml' }, { per: '100ml' }), '1')
    expect(food).toMatchObject({ basis: '100ml', portions: [{ name: '1 serving: 1 bottle (325 ml)', grams: 325 }] })
  })
  it('uses the per-ml values when the serving is in ml', () => {
    const perMl = { per: '100ml', source: 'packaging', preparation: 'as_sold', nutrients: { 'energy-kcal': n(42) } }
    const food = readProduct(product({ serving_quantity: 330, serving_quantity_unit: 'ml' }, {}, [perMl]), '1')
    expect(food).toMatchObject({ basis: '100ml', per: { calories: 42 }, portions: [{ grams: 330 }] })
  })
  it('never treats ml as grams', () => {
    const food = readProduct(product({ serving_quantity: 330, serving_quantity_unit: 'ml' }), '1')
    expect(food).toMatchObject({ basis: '100g', portions: [] })
  })
  it('converts kilojoules only when calories are missing', () => {
    const { per } = readProduct(product({}, { nutrients: { 'energy-kj': n(418.4) } }), '1')
    expect(per.calories).toBeCloseTo(100)
  })
  it('explains a product that is gone', () => expect(() => readProduct({ errors: [] }, '1')).toThrow(OffError))
})

describe('search results', () => {
  it('tidies names, drops unusable ones and puts blanks last', () => {
    const hits = readHits({
      hits: [
        { code: '1', product_name: 'Greek Yogurt', brands: ['xx:premier-protein'] },
        { code: '2', product_name: 'Kraft Dinner', brands: ['xx:kraft'], quantity: '200 g', nutriments: { 'energy-kcal_100g': 440 } },
        { code: '3' }, { code: '../x', product_name: 'Bad' },
      ],
    })
    expect(hits).toEqual([
      { code: '2', name: 'Kraft Dinner', size: '200 g', calories: 440 },
      { code: '1', name: 'Greek Yogurt, Premier Protein', size: '', calories: null },
    ])
  })
  it('strips search commands from what was typed', () => {
    expect(cleanQuery('KD "original" brands:x (2%) *')).toBe('kd original brands x 2%')
    expect(cleanQuery('Crème brûlée')).toBe('crème brûlée')
  })
})

describe('looksWrong', () => {
  const check = (calories: number, protein: number, fat: number, carbs: number) =>
    looksWrong({ basis: '100g', per: { calories, protein, fat, carbs } })
  it('catches the 3-calorie Kraft Dinner', () => expect(check(3.4, 13.6, 3.4, 70.5)).toBe(true))
  it('catches impossible amounts', () => expect(check(400, 60, 10, 60)).toBe(true))
  it('accepts normal foods', () => {
    expect(check(68.6, 9.7, 1.7, 4)).toBe(false)
    expect(check(364.7, 12.9, 2.9, 71.8)).toBe(false)
    expect(check(884, 0, 100, 0)).toBe(false)
  })
})
