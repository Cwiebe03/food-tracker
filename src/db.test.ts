import 'fake-indexeddb/auto'
import { openDB } from 'idb'
import { expect, it } from 'vitest'
import {
  deleteEntry, getAllData, getBackupStatus, getDb, getEntries, getFoods, getMeals, getTargets, logFood, logMeal,
  deleteEntries, saveMeal,
  deleteWeighIn, getWeighIns, saveWeighIn,
  restoreBackup, saveEntry, saveFood, saveTargets,
  answerCheckIn, getCheckInRecord,
  addWater, getWater, getWaterGoal, saveWater,
} from './db'
import type { Meal } from './meals'
import type { Food } from './foods'
import type { Entry } from './nutrition'

const entry = (id: string, day: string, loggedAt: number): Entry => ({
  id, day, loggedAt, name: id, basis: 'serving', amount: 1, source: 'manual',
  per: { calories: 100, protein: null, fat: 0, carbs: 5 },
})

const food = (id: string): Food => ({
  id, source: 'cnf', name: id, basis: '100g', portions: [], favourite: false, lastUsed: 1,
  per: { calories: 100, protein: 1, fat: 1, carbs: 1 },
})

const meal: Meal = {
  id: 'm', name: 'Meal', lastUsed: null,
  items: [{ name: 'cnf:1', basis: '100g', amount: 50, source: 'cnf', foodId: 'cnf:1', per: { calories: 100, protein: 1, fat: 1, carbs: 1 } }],
}

it('upgrades a phone that already has the step 1 version', async () => {
  const old = await openDB('food-tracker', 1, { upgrade: (db) => void db.createObjectStore('meta') })
  await old.put('meta', '123', 'testNumber')
  await old.put('meta', 'kept', 'other')
  old.close()
  const db = await getDb()
  expect(await db.get('meta', 'testNumber')).toBeUndefined()
  expect(await db.get('meta', 'other')).toBe('kept')
  expect(await getEntries('2026-06-10')).toEqual([])
})

it('has no targets until they are entered', async () => {
  expect(await getTargets()).toBeUndefined()
  const targets = { calories: 2000, protein: 100, fat: 50, carbs: 200 }
  await saveTargets(targets, '2026-06-01')
  expect(await getTargets()).toEqual(targets)
})

it('changes targets only when the check-in is accepted, and remembers the day', async () => {
  const targets = { calories: 2000, protein: 100, fat: 50, carbs: 200 }
  expect(await getCheckInRecord()).toEqual({ changedDay: null, answer: null }) // first setup isn't a change
  await answerCheckIn('2026-06-01', '2026-06-08')
  expect(await getTargets()).toEqual(targets)
  expect(await getCheckInRecord()).toEqual({ changedDay: null, answer: { week: '2026-06-01', accepted: false } })
  const more = { ...targets, calories: 2150, carbs: 238 }
  await answerCheckIn('2026-06-08', '2026-06-15', more)
  expect(await getTargets()).toEqual(more)
  expect(await getCheckInRecord()).toEqual({ changedDay: '2026-06-15', answer: { week: '2026-06-08', accepted: true } })
  await saveTargets({ ...more, protein: 110 }, '2026-06-20')
  expect((await getCheckInRecord()).changedDay).toBe('2026-06-15')
  await saveTargets(targets, '2026-06-21')
  expect(await getCheckInRecord()).toEqual({ changedDay: '2026-06-21', answer: { week: '2026-06-08', accepted: true } })
})

it('lists one day in the order logged, then edits and deletes', async () => {
  await saveEntry(entry('late', '2026-06-10', 2))
  await saveEntry(entry('early', '2026-06-10', 1))
  await saveEntry(entry('other day', '2026-06-11', 3))
  expect((await getEntries('2026-06-10')).map((e) => e.id)).toEqual(['early', 'late'])
  await saveEntry({ ...entry('late', '2026-06-10', 2), amount: 3 })
  await deleteEntry('early')
  expect(await getEntries('2026-06-10')).toEqual([{ ...entry('late', '2026-06-10', 2), amount: 3 }])
})

it('remembers a food when it is logged, and forgets it when nothing is left to keep', async () => {
  await logFood({ ...entry('logged', '2026-06-20', 1), foodId: 'cnf:1' }, food('cnf:1'))
  expect(await getEntries('2026-06-20')).toHaveLength(1)
  expect((await getFoods()).map((f) => f.id)).toEqual(['cnf:1'])
  await deleteEntry('logged')
  await saveFood({ ...food('cnf:1'), lastUsed: null })
  expect(await getFoods()).toEqual([])
})

it('logs a meal, undoes it, and carries a correction into it', async () => {
  await saveMeal(meal)
  await logMeal([entry('m1', '2026-06-21', 1), entry('m2', '2026-06-21', 2)], { ...meal, lastUsed: 9 })
  expect(await getEntries('2026-06-21')).toHaveLength(2)
  expect((await getMeals())[0]!.lastUsed).toBe(9)
  await deleteEntries(['m1', 'm2'])
  expect(await getEntries('2026-06-21')).toEqual([])
  const before = food('cnf:1')
  await saveFood({ ...before, correction: { name: 'Mine', per: { ...before.per, calories: 90 } } }, before)
  expect((await getMeals())[0]!.items[0]).toMatchObject({ name: 'Mine', per: { calories: 90 }, source: 'cnf-corrected' })
})

it('keeps one weigh-in a day, in date order', async () => {
  await saveWeighIn({ day: '2026-06-02', pounds: 199 })
  await saveWeighIn({ day: '2026-06-01', pounds: 200 })
  await saveWeighIn({ day: '2026-06-02', pounds: 198 })
  expect((await getWeighIns()).map((w) => w.pounds)).toEqual([200, 198])
  await deleteWeighIn('2026-06-01')
  expect(await getWeighIns()).toHaveLength(1)
})

it('counts every quick tap of water, per day', async () => {
  await Promise.all([addWater('2026-06-05', 250), addWater('2026-06-05', 250), addWater('2026-06-05', 500), addWater('2026-06-06', 500)])
  expect([await getWater('2026-06-05'), await getWater('2026-06-06'), await getWater('2026-06-07')]).toEqual([1000, 500, 0])
  await addWater('2026-06-06', -500)
  expect((await getAllData()).water).toEqual([{ day: '2026-06-05', ml: 1000 }])
  await saveWater({ day: '2026-06-05', ml: 0 }, 2000)
  expect([await getWater('2026-06-05'), await getWaterGoal()]).toEqual([0, 2000])
})

it('restores a backup over what is there, all or nothing', async () => {
  const before = await getAllData()
  expect(before.entries).toHaveLength(2)
  const targets = { calories: 1800, protein: 90, fat: 40, carbs: 180 }

  // A function can't be stored, so this fails partway through.
  const bad = { ...entry('bad', '2026-07-01', 1), name: (() => {}) as unknown as string }
  await expect(
    restoreBackup({ day: '2026-07-01', targets, entries: [entry('ok', '2026-07-01', 1), bad], foods: [], meals: [], weighIns: [], goalWeight: null, checkIn: { changedDay: null, answer: null }, water: [], waterGoal: null }),
  ).rejects.toThrow()
  expect(await getAllData()).toEqual(before)

  await restoreBackup({ day: '2026-07-02', targets, entries: [entry('new', '2026-07-01', 1)], foods: [food('a')], meals: [meal], weighIns: [{ day: '2026-06-30', pounds: 200 }], goalWeight: 180, checkIn: { changedDay: '2026-06-29', answer: null }, water: [{ day: '2026-06-28', ml: 750 }], waterGoal: 2000 })
  expect(await getAllData()).toEqual({ targets, entries: [entry('new', '2026-07-01', 1)], foods: [food('a')], meals: [meal], weighIns: [{ day: '2026-06-30', pounds: 200 }], goalWeight: 180, checkIn: { changedDay: '2026-06-29', answer: null }, water: [{ day: '2026-06-28', ml: 750 }], waterGoal: 2000 })
  expect(await getBackupStatus()).toEqual({ lastBackupDay: '2026-07-02', firstEntryDay: '2026-06-28' })
})
