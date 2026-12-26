import { type DBSchema, type IDBPDatabase, openDB } from 'idb'
import type { Backup, BackupData, BackupStatus } from './backup'
import type { Entry, Targets } from './nutrition'

interface FoodTrackerDB extends DBSchema {
  /** Small single values, such as the daily targets. */
  meta: { key: string; value: unknown }
  entries: { key: string; value: Entry; indexes: { day: string } }
}

let connection: Promise<IDBPDatabase<FoodTrackerDB>> | undefined

/** To change the layout later, raise the version and add an `if (oldVersion < n)` step. */
export function getDb() {
  connection ??= openDB<FoodTrackerDB>('food-tracker', 2, {
    upgrade(db, oldVersion, _newVersion, tx) {
      if (oldVersion < 1) db.createObjectStore('meta')
      if (oldVersion < 2) {
        db.createObjectStore('entries', { keyPath: 'id' }).createIndex('day', 'day')
        void tx.objectStore('meta').delete('testNumber') // left over from the step 1 check screen
      }
    },
    // Another window has a newer version: let go, so its upgrade isn't stuck.
    blocking(_current, _blocked, event) {
      ;(event.target as IDBDatabase).close()
      connection = undefined
    },
    terminated() {
      connection = undefined // the phone closed it; reopen on the next call
    },
  }).catch((error) => {
    connection = undefined // let the next call try again
    throw error
  })
  return connection
}

export async function getTargets(): Promise<Targets | undefined> {
  return (await (await getDb()).get('meta', 'targets')) as Targets | undefined
}

export async function saveTargets(targets: Targets): Promise<void> {
  await (await getDb()).put('meta', targets, 'targets')
}

export async function getEntries(day: string): Promise<Entry[]> {
  const entries = await (await getDb()).getAllFromIndex('entries', 'day', day)
  return entries.sort((a, b) => a.loggedAt - b.loggedAt)
}

/** Adds a new entry, or replaces the one with the same id. */
export async function saveEntry(entry: Entry): Promise<void> {
  await (await getDb()).put('entries', entry)
}

export async function deleteEntry(id: string): Promise<void> {
  await (await getDb()).delete('entries', id)
}

export async function getAllData(): Promise<BackupData> {
  const tx = (await getDb()).transaction(['meta', 'entries'])
  const [targets, entries] = await Promise.all([
    tx.objectStore('meta').get('targets') as Promise<Targets | undefined>,
    tx.objectStore('entries').getAll(),
    tx.done,
  ])
  return { targets: targets ?? null, entries }
}

/** Replaces everything with a backup. If any part fails, nothing changes. */
export async function restoreBackup(backup: Backup): Promise<void> {
  const tx = (await getDb()).transaction(['meta', 'entries'], 'readwrite')
  const meta = tx.objectStore('meta')
  const entries = tx.objectStore('entries')
  // Any failed write cancels the whole transaction, and tx.done reports it.
  const queue = (write: Promise<unknown>) => void write.catch(() => {})
  try {
    queue(entries.clear())
    for (const entry of backup.entries) queue(entries.put(entry))
    queue(backup.targets ? meta.put(backup.targets, 'targets') : meta.delete('targets'))
    queue(meta.put(backup.day, 'lastBackupDay'))
    queue(meta.delete('backupSnoozedDay'))
  } catch (error) {
    tx.done.catch(() => {}) // expected, because of the abort
    tx.abort()
    throw error
  }
  await tx.done
}

export async function getBackupStatus(): Promise<BackupStatus> {
  const tx = (await getDb()).transaction(['meta', 'entries'])
  const meta = tx.objectStore('meta')
  const [lastBackupDay, snoozedDay, first] = await Promise.all([
    meta.get('lastBackupDay') as Promise<string | undefined>,
    meta.get('backupSnoozedDay') as Promise<string | undefined>,
    tx.objectStore('entries').index('day').openKeyCursor(),
  ])
  return { lastBackupDay, snoozedDay, firstEntryDay: first?.key }
}

export async function markBackedUp(day: string): Promise<void> {
  await (await getDb()).put('meta', day, 'lastBackupDay')
}

export async function snoozeBackup(day: string): Promise<void> {
  await (await getDb()).put('meta', day, 'backupSnoozedDay')
}
