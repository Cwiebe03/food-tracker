import { type DBSchema, type IDBPDatabase, openDB } from 'idb'

interface FoodTrackerDB extends DBSchema {
  /** Small single values, such as when the app was first opened. */
  meta: { key: string; value: unknown }
}

let connection: Promise<IDBPDatabase<FoodTrackerDB>> | undefined

/** To change the layout later, raise the version and add an `if (oldVersion < n)` step. */
export function getDb() {
  connection ??= openDB<FoodTrackerDB>('food-tracker', 1, {
    upgrade(db, oldVersion) {
      if (oldVersion < 1) db.createObjectStore('meta')
    },
  }).catch((error) => {
    connection = undefined // let the next call try again
    throw error
  })
  return connection
}

export async function getMeta<T>(key: string): Promise<T | undefined> {
  return (await (await getDb()).get('meta', key)) as T | undefined
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  await (await getDb()).put('meta', value, key)
}
