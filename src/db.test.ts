import 'fake-indexeddb/auto'
import { openDB } from 'idb'
import { expect, it } from 'vitest'
import {
  deleteEntry, getAllData, getBackupStatus, getDb, getEntries, getTargets, restoreBackup, saveEntry, saveTargets,
} from './db'
import type { Entry } from './nutrition'

const entry = (id: string, day: string, loggedAt: number): Entry => ({
  id, day, loggedAt, name: id, basis: 'serving', amount: 1, source: 'manual',
  per: { calories: 100, protein: null, fat: 0, carbs: 5 },
})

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
  await saveTargets(targets)
  expect(await getTargets()).toEqual(targets)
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

it('restores a backup over what is there, all or nothing', async () => {
  const before = await getAllData()
  expect(before.entries).toHaveLength(2)
  const targets = { calories: 1800, protein: 90, fat: 40, carbs: 180 }

  // A function can't be stored, so this fails partway through.
  const bad = { ...entry('bad', '2026-07-01', 1), name: (() => {}) as unknown as string }
  await expect(
    restoreBackup({ day: '2026-07-01', targets, entries: [entry('ok', '2026-07-01', 1), bad] }),
  ).rejects.toThrow()
  expect(await getAllData()).toEqual(before)

  await restoreBackup({ day: '2026-07-02', targets, entries: [entry('new', '2026-07-01', 1)] })
  expect(await getAllData()).toEqual({ targets, entries: [entry('new', '2026-07-01', 1)] })
  expect(await getBackupStatus()).toEqual({ lastBackupDay: '2026-07-02', firstEntryDay: '2026-07-01' })
})
