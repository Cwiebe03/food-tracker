import { type DBSchema, type IDBPDatabase, openDB } from 'idb'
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
