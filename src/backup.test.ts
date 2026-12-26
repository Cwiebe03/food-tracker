import { describe, expect, it } from 'vitest'
import { BackupError, createBackup, isBackupDue, readBackup } from './backup'
import type { Entry } from './nutrition'

const targets = { calories: 2000, protein: 100, fat: 50, carbs: 200 }
const entry: Entry = {
  id: 'a', day: '2026-06-10', loggedAt: 1, name: 'Crêpe “plain”', basis: '100g', amount: 62.5, source: 'manual',
  per: { calories: 100.25, protein: null, fat: 0, carbs: 5 },
}
const file = (change: object) => JSON.stringify({ ...JSON.parse(createBackup({ targets, entries: [entry] }, '2026-06-10')), ...change })

describe('backup file', () => {
  it('comes back exactly as it was saved, keeping "not known" apart from zero', () => {
    expect(readBackup(createBackup({ targets, entries: [entry] }, '2026-06-10'))).toEqual({
      day: '2026-06-10', targets, entries: [entry],
    })
  })
  it('allows an empty diary', () => {
    expect(readBackup(createBackup({ targets: null, entries: [] }, '2026-06-10')).entries).toEqual([])
  })
  it.each(['', 'hello', '[]', 'null', '{"app":"something else"}'])('rejects a different file: %j', (text) => {
    expect(() => readBackup(text)).toThrow('isn’t a Food Tracker backup')
  })
  it('explains a backup from a newer app', () => {
    expect(() => readBackup(file({ format: 2 }))).toThrow('newer version')
  })
  it.each([
    ['no entries', { entries: undefined }],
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
