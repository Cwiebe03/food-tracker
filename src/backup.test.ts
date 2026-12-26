import { describe, expect, it } from 'vitest'
import { BackupError, createBackup, isBackupDue, readBackup } from './backup'
import type { Food } from './foods'
import type { Meal } from './meals'
import type { Entry } from './nutrition'

const targets = { calories: 2000, protein: 100, fat: 50, carbs: 200 }
const entry: Entry = {
  id: 'a', day: '2026-06-10', loggedAt: 1, name: 'Crêpe “plain”', basis: '100g', amount: 62.5, source: 'manual',
  per: { calories: 100.25, protein: null, fat: 0, carbs: 5 },
}
const food: Food = {
  id: 'cnf:1', source: 'cnf', name: 'Egg', basis: '100g', per: { calories: 150, protein: 12, fat: 10, carbs: null },
  portions: [{ name: '1 large egg', grams: 52.61 }], favourite: true, lastUsed: 5,
  correction: { name: 'My egg', per: { calories: 140, protein: 12, fat: 10, carbs: 1 } },
  lastAmount: { amount: 2, portion: '1 large egg' },
}
const picked: Entry = { ...entry, id: 'b', source: 'cnf-corrected', foodId: 'cnf:1', portion: { name: '1 large egg', count: 2 } }
const { id: _i, day: _d, loggedAt: _l, ...item } = picked
const meal: Meal = { id: 'm', name: 'Breakfast', items: [item], lastUsed: null }
const weight = { weighIns: [{ day: '2026-06-09', pounds: 198.4 }], goalWeight: 180, checkIn: { changedDay: '2026-06-08', answer: { week: '2026-06-01', accepted: true } }, water: [{ day: '2026-06-09', ml: 1250 }], waterGoal: 2000 }
const noWeight = { weighIns: [], goalWeight: null, checkIn: { changedDay: null, answer: null }, water: [], waterGoal: null }
const file = (change: object) => JSON.stringify({ ...JSON.parse(createBackup({ targets, entries: [entry], foods: [food], meals: [meal], ...weight }, '2026-06-10')), ...change })

describe('backup file', () => {
  it('comes back exactly as it was saved, keeping "not known" apart from zero', () => {
    expect(readBackup(createBackup({ targets, entries: [entry, picked], foods: [food], meals: [meal], ...weight }, '2026-06-10'))).toEqual({
      day: '2026-06-10', targets, entries: [entry, picked], foods: [food], meals: [meal], ...weight,
    })
  })
  it('still reads backups made before foods were saved', () => {
    expect(readBackup(file({ format: 1, foods: undefined }))).toEqual({
      day: '2026-06-10', targets, entries: [entry], foods: [], meals: [], ...noWeight,
    })
  })
  it('keeps packaged foods, millilitres and estimates', () => {
    const drink: Food = { ...food, id: 'off:1', source: 'off', basis: '100ml', estimated: ['fat'] }
    const sip: Entry = { ...entry, source: 'off', basis: '100ml', estimated: ['fat'] }
    const back = readBackup(createBackup({ targets, entries: [sip], foods: [drink], meals: [], ...noWeight }, '2026-06-10'))
    expect(back).toMatchObject({ entries: [sip], foods: [drink] })
    expect(() => readBackup(file({ foods: [{ ...drink, estimated: ['salt'] }] }))).toThrow(BackupError)
  })
  it('still reads version 2 backups', () => {
    expect(readBackup(file({ format: 2 })).foods).toEqual([food])
  })
  it('still reads version 5 backups', () => {
    const back = readBackup(file({ format: 5, checkIn: undefined }))
    expect(back).toMatchObject({ goalWeight: 180, checkIn: { changedDay: null, answer: null } })
  })
  it('still reads version 6 backups, made before water', () => {
    const back = readBackup(file({ format: 6, water: undefined, waterGoal: undefined }))
    expect(back).toMatchObject({ checkIn: weight.checkIn, water: [], waterGoal: null })
  })
  it('allows an empty diary', () => {
    expect(readBackup(createBackup({ targets: null, entries: [], foods: [], meals: [], ...noWeight }, '2026-06-10')).entries).toEqual([])
  })
  it.each(['', 'hello', '[]', 'null', '{"app":"something else"}'])('rejects a different file: %j', (text) => {
    expect(() => readBackup(text)).toThrow('isn’t a Food Tracker backup')
  })
  it('explains a backup from a newer app', () => {
    expect(() => readBackup(file({ format: 8 }))).toThrow('newer version')
  })
  it.each([
    ['no entries', { entries: undefined }],
    ['weigh-ins left out', { weighIns: undefined }],
    ['an impossible weight', { weighIns: [{ day: '2026-06-09', pounds: 5 }] }],
    ['two weights on one day', { weighIns: [weight.weighIns[0], weight.weighIns[0]] }],
    ['check-in left out', { checkIn: undefined }],
    ['a broken check-in', { checkIn: { changedDay: null, answer: { week: 'June', accepted: true } } }],
    ['water left out', { water: undefined }],
    ['impossible water', { water: [{ day: '2026-06-09', ml: -5 }] }],
    ['water goal left out', { waterGoal: undefined }],
    ['goal left out', { goalWeight: undefined }],
    ['meals left out', { meals: undefined }],
    ['a meal with a bad food', { meals: [{ ...meal, items: [{ ...item, amount: -1 }] }] }],
    ['an empty meal', { meals: [{ ...meal, items: [] }] }],
    ['foods left out', { foods: undefined }],
    ['a food with a bad portion', { foods: [{ ...food, portions: [{ name: 'x', grams: 0 }] }] }],
    ['a food with a bad correction', { foods: [{ ...food, correction: { name: 'x' } }] }],
    ['an unknown source', { entries: [{ ...entry, source: 'guess' }] }],
    ['bad targets', { targets: { ...targets, fat: 'x' } }],
    ['targets left out', { targets: undefined }],
    ['impossible day', { entries: [{ ...entry, day: '2026-02-31' }] }],
    ['negative calories', { entries: [{ ...entry, per: { ...entry.per, calories: -1 } }] }],
    ['a nutrient left out', { entries: [{ ...entry, per: { calories: 1, protein: 1, fat: 1 } }] }],
    ['zero amount', { entries: [{ ...entry, amount: 0 }] }],
    ['the same food id twice', { entries: [entry, entry] }],
    ['one bad entry among good ones', { entries: [entry, { id: 'b' }] }],
  ])('rejects a damaged file: %s', (_name, change) => {
    expect(() => readBackup(file(change))).toThrow(BackupError)
  })
})

describe('isBackupDue', () => {
  it('stays quiet with no food logged', () => expect(isBackupDue({}, '2026-06-10')).toBe(false))
  it('counts from the first food when there is no backup', () => {
    expect(isBackupDue({ firstEntryDay: '2026-06-01' }, '2026-06-07')).toBe(false)
    expect(isBackupDue({ firstEntryDay: '2026-06-01' }, '2026-06-08')).toBe(true)
  })
  it('counts from the last backup', () => {
    const status = { firstEntryDay: '2026-01-01', lastBackupDay: '2026-06-01' }
    expect(isBackupDue(status, '2026-06-07')).toBe(false)
    expect(isBackupDue(status, '2026-06-08')).toBe(true)
  })
  it('"Later" hides it until the next day', () => {
    const status = { firstEntryDay: '2026-06-01', snoozedDay: '2026-06-08' }
    expect(isBackupDue(status, '2026-06-08')).toBe(false)
    expect(isBackupDue(status, '2026-06-09')).toBe(true)
  })
  it('works across a clock change', () => {
    expect(isBackupDue({ firstEntryDay: '2026-03-05' }, '2026-03-12')).toBe(true)
  })
})
