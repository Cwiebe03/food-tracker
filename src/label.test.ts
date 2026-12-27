import { expect, test } from 'vitest'
import { entryNutrients } from './nutrition'
import { makeEntry } from './foods'
import { addsUp, isRightWayRound, labelFood, labelWords, lookAtText, readLabelText, settle } from './label'

const bilingual = `Nutrition Facts
Valeur nutritive
Per 4 crackers (20 g)
pour 4 craquelins (20 g)
% Daily Value*
Calories 80 % valeur quotidienne
Fat / Lipides 2.5 g 3%
Saturated / saturés 0.4 g 2%
+ Trans / trans 0 g
Carbohydrate / Glucides 12 g
Fibre / Fibres 1 g 4%
Sugars / Sucres 4 g 4%
Protein / Protéines 3 g
Cholesterol / Cholestérol 0 mg
*5% or less is a little, 15% or more is a lot`

test('reads a Canadian label', () => {
  expect(readLabelText(bilingual)).toMatchObject({
    serving: { size: 20, unit: 'g' },
    per: { calories: 80, protein: 3, fat: 2.5, carbs: 12 },
  })
})

test('reads an American label, skipping the 2,000 calorie footnote', () => {
  const text = `8 servings per container
Serving size 2/3 cup (55g)
Calories 230
Total Fat 8g 10%
Saturated Fat 1g 5%
Trans Fat 0g
Total Carbohydrate 37g 13%
Protein 3g
2,000 calories a day is used for general nutrition advice.`
  expect(readLabelText(text)).toMatchObject({
    serving: { size: 55, unit: 'g' },
    per: { calories: 230, protein: 3, fat: 8, carbs: 37 },
  })
})

test('drinks are in millilitres, and decimal commas work', () => {
  const { serving, per } = readLabelText('Pour 1 tasse (250 mL)\nCalories 130\nLipides 4,5 g\nGlucides 13 g\nProtéines 9 g')
  expect(serving).toEqual({ size: 250, unit: 'ml' })
  expect(per.fat).toBe(4.5)
})

test('a "g" read as 9 is settled by the calories', () => {
  const { per } = readLabelText('Per 5 tbsp (28 g)\nCalories 100\nFat 19\nCarbohydrate 18 g\nProtein 69')
  expect(per).toEqual({ calories: 100, protein: 6, fat: 1, carbs: 18 })
})

test('without the calories, an unclear amount is left blank', () => {
  const { per } = readLabelText('Fat 19\nCarbohydrate 18 g\nProtein 6 g')
  expect(per).toEqual({ calories: null, protein: 6, fat: null, carbs: 18 })
})

test('missing and "less than" amounts are blank, never zero', () => {
  const { per, serving } = readLabelText('Calories 5\nFat 0 g\nCarbohydrate less than 1 g\nPotassium 20 mg')
  expect(per).toEqual({ calories: 5, protein: null, fat: 0, carbs: null })
  expect(serving).toBeNull()
})

test('percentages, milligrams and other fats are never used', () => {
  const { per } = readLabelText('Calories 90\nSaturated Fat 3 g\nFat 7 %\nCarbohydrate 200 mg')
  expect(per).toEqual({ calories: 90, protein: null, fat: null, carbs: null })
})

test('impossible amounts are dropped', () => {
  expect(readLabelText('Per 5 tbsp (28 g)\nCalories 110\nFat 359g').per.fat).toBeNull()
})

test('English and French values that disagree are left blank', () => {
  expect(readLabelText('Protein 3 g\nProtéines 8 g').per.protein).toBeNull()
  expect(readLabelText('Calories 140\nCalories 110').per.calories).toBeNull()
})

test('text that isn’t a label gives nothing', () => {
  expect(readLabelText('High protein crackers\nBest before 2027')).toMatchObject({
    serving: null,
    per: { calories: null, protein: null, fat: null, carbs: null },
  })
})

test('numbers the calories can’t confirm need two looks that agree', () => {
  const a = lookAtText('Per 1 bar (40 g)\nCalories 150\nFat 5 g')
  const b = lookAtText('Calories 160\nFat 5 g\nProtein 10 g')
  expect(settle([a, b])).toMatchObject({
    serving: { size: 40, unit: 'g' },
    per: { calories: null, protein: null, fat: 5, carbs: null },
  })
})

test('checks that the calories add up', () => {
  expect(addsUp({ calories: 80, protein: 3, fat: 2.5, carbs: 12 })).toBe(true)
  expect(addsUp({ calories: 80, protein: 3, fat: 25, carbs: 12 })).toBe(false)
  expect(addsUp({ calories: 80, protein: null, fat: 2.5, carbs: 12 })).toBeNull()
})

test('a label food can be logged in servings or grams', () => {
  const food = labelFood('my:1', 'Crackers', { size: 30, unit: 'g' }, { calories: 130, protein: 3, fat: null, carbs: 20 })
  const when = { id: 'a', day: '2026-06-10', loggedAt: 0 }
  const two = entryNutrients(makeEntry(food, { amount: 2, portion: '1 serving' }, when))
  expect(two.calories).toBeCloseTo(260, 2)
  expect(two.fat).toBeNull()
  expect(entryNutrients(makeEntry(food, { amount: 45, portion: null }, when)).calories).toBeCloseTo(195, 2)
  expect(labelFood('my:1', 'Bar', null, food.per).basis).toBe('serving')
})

test('a lost decimal point in the fat is put back only when the calories prove it', () => {
  const rest = 'Carbohydrate 19 g\nProtein 3 g'
  expect(readLabelText(`Calories 110\nFat 25 g\n${rest}`).per.fat).toBe(2.5)
  expect(readLabelText(`Calories 310\nFat 25 g\n${rest}`).per.fat).toBe(25)
  expect(readLabelText(`Fat 25 g\n${rest}`).per.fat).toBeNull()
  expect(readLabelText('Fat 05 g').per.fat).toBe(0.5)
})

test('amounts with too much energy for the calories are blanked, not used', () => {
  const { per } = readLabelText('Calories 120\nFat 12 g\nCarbohydrate 25 g\nProtein 2 g')
  expect(per).toEqual({ calories: null, protein: 2, fat: null, carbs: null })
  expect(readLabelText('Fat .5 g').per.fat).toBeNull()
})

test('calories a label would never print are blank', () => {
  expect(readLabelText('Calories 177').per.calories).toBeNull()
  expect(readLabelText('Calories 21').per.calories).toBeNull()
  expect(readLabelText('Calories 45').per.calories).toBe(45)
})

test('a curved label is settled from several looks', () => {
  // What the reader made of the owner's photo of a 35 g roll.
  const looks = [
    'Por 1 Roll (35 [)] hy\npour 1 Petit Pain (5 9)\nCalories 110, %\nFat / Lipides 25 g\nCarbohydrate / Glucides 19 g\nProtein / Protéines J g',
    'Per 1 Roll (35 ive\nCalories 104 aio\nFat 7 Lipides 25 ¢\nCarbohydrate / Glucides 13 g\nProtein / Protéines 3g |',
    'pour 1 Petit Pain (35\nCalories 110\nCarbohydrate / Glucides 13 g',
  ].map(lookAtText)
  expect(settle(looks)).toMatchObject({
    serving: { size: 35, unit: 'g' },
    per: { calories: 110, protein: 3, fat: 2.5, carbs: 19 },
  })
  // Without the calories there's nothing to check against, so the doubtful ones stay blank.
  const unsure = settle(looks.map((look) => ({ ...look, calories: [] })))
  expect(unsure.per).toEqual({ calories: null, protein: null, fat: null, carbs: null })
})

test('a protein bar with lots of fibre is not doubted', () => {
  const bar = readLabelText('Per 1 bar (60 g)\nCalories 190\nFat 8 g\nCarbohydrate 21 g\nFibre 14 g\nProtein 21 g')
  expect(bar.light).toBe(14)
  expect(addsUp(bar.per, bar.light)).toBe(true)
  expect(bar.per).toEqual({ calories: 190, protein: 21, fat: 8, carbs: 21 })
})

test('the serving size is found when "Per" is lost', () => {
  expect(readLabelText('2 Cup (74 q)\nCarbohydrate 53 g').serving).toEqual({ size: 74, unit: 'g' })
})

test('a sideways or partly hidden label is noticed', () => {
  expect(isRightWayRound(labelWords(bilingual))).toBe(true)
  expect(isRightWayRound(labelWords('Calories 90\nLipides 7 g\nGlucides 3 g\nProtéines 4 g'))).toBe(true)
  expect(isRightWayRound(labelWords('EES £55828 £ (T= 8315 o%'))).toBe(false)
  // The next jar's label, cut off by the edge of the photo.
  expect(isRightWayRound(labelWords('Fat / Lipides 8 g 11%\nCarbohydrate / Glucides 2 g'))).toBe(false)
})

test('a slash read as a 7 isn’t an amount', () => {
  expect(readLabelText('Fat 7 Lipides 2 g').per.fat).toBe(2)
  expect(readLabelText('Fat 7 g').per.fat).toBe(7)
})

test('a number that runs into a stray letter is blank', () => {
  expect(readLabelText('Carbohydrate / Glucides 3s g').per.carbs).toBeNull()
})
