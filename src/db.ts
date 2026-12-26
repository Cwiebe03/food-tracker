import { type DBSchema, type IDBPDatabase, openDB } from 'idb'
import { type Food, isWorthKeeping } from './foods'
import { type Meal, mealsAfterCorrection } from './meals'
import { type CheckInRecord, NO_RECORD } from './checkIn'
import { changeWater, type WaterDay } from './water'
import type { WeighIn } from './weight'
import type { Backup, BackupData, BackupStatus } from './backup'
import type { Entry, Targets } from './nutrition'

interface FoodTrackerDB extends DBSchema {
  /** Small single values, such as the daily targets. */
  meta: { key: string; value: unknown }
  entries: { key: string; value: Entry; indexes: { day: string } }
  /** Foods used, starred, corrected or typed in. */
  foods: { key: string; value: Food }
  meals: { key: string; value: Meal }
  weighIns: { key: string; value: WeighIn }
  water: { key: string; value: WaterDay }
}

let connection: Promise<IDBPDatabase<FoodTrackerDB>> | undefined

/** To change the layout later, raise the version and add an `if (oldVersion < n)` step. */
export function getDb() {
  connection ??= openDB<FoodTrackerDB>('food-tracker', 6, {
    upgrade(db, oldVersion, _newVersion, tx) {
      if (oldVersion < 1) db.createObjectStore('meta')
      if (oldVersion < 6) db.createObjectStore('water', { keyPath: 'day' })
      if (oldVersion < 5) db.createObjectStore('weighIns', { keyPath: 'day' })
      if (oldVersion < 4) db.createObjectStore('meals', { keyPath: 'id' })
      if (oldVersion < 3) db.createObjectStore('foods', { keyPath: 'id' })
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

/** Saves targets typed in Settings, and notes the day if the calories changed. */
export async function saveTargets(targets: Targets, today: string): Promise<void> {
  const tx = (await getDb()).transaction('meta', 'readwrite')
  const [old, record] = await Promise.all([
    tx.store.get('targets') as Promise<Targets | undefined>,
    tx.store.get('checkIn') as Promise<CheckInRecord | undefined>,
  ])
  const writes: Promise<unknown>[] = [tx.store.put(targets, 'targets')]
  if (old && old.calories !== targets.calories) {
    writes.push(tx.store.put({ ...(record ?? NO_RECORD), changedDay: today }, 'checkIn'))
  }
  await Promise.all([...writes, tx.done])
}

export async function getCheckInRecord(): Promise<CheckInRecord> {
  return ((await (await getDb()).get('meta', 'checkIn')) as CheckInRecord | undefined) ?? NO_RECORD
}

/** Remembers the answer. New targets are given only when the owner said yes, and save with it. */
export async function answerCheckIn(week: string, today: string, accepted?: Targets): Promise<void> {
  const tx = (await getDb()).transaction('meta', 'readwrite')
  const old = ((await tx.store.get('checkIn')) as CheckInRecord | undefined) ?? NO_RECORD
  const record: CheckInRecord = {
    changedDay: accepted ? today : old.changedDay,
    answer: { week, accepted: accepted !== undefined },
  }
  const writes: Promise<unknown>[] = [tx.store.put(record, 'checkIn')]
  if (accepted) writes.push(tx.store.put(accepted, 'targets'))
  await Promise.all([...writes, tx.done])
}

export async function getEntries(day: string): Promise<Entry[]> {
  const entries = await (await getDb()).getAllFromIndex('entries', 'day', day)
  return entries.sort((a, b) => a.loggedAt - b.loggedAt)
}

/** Adds a new entry, or replaces the one with the same id. */
export async function saveEntry(entry: Entry): Promise<void> {
  await (await getDb()).put('entries', entry)
}

export async function getFoods(): Promise<Food[]> {
  return (await getDb()).getAll('foods')
}

/**
 * Saves a food, or forgets it when there's nothing left worth keeping. Give the version before a
 * correction to carry the change into saved meals.
 */
export async function saveFood(food: Food, before?: Food): Promise<void> {
  const tx = (await getDb()).transaction(['foods', 'meals'], 'readwrite')
  const foods = tx.objectStore('foods')
  const meals = tx.objectStore('meals')
  await (isWorthKeeping(food) ? foods.put(food) : foods.delete(food.id))
  if (before) {
    for (const meal of mealsAfterCorrection(await meals.getAll(), before, food)) await meals.put(meal)
  }
  await tx.done
}

/** In date order, because the day is the key. */
export async function getWeighIns(): Promise<WeighIn[]> {
  return (await getDb()).getAll('weighIns')
}

/** Adds a weigh-in, or replaces the one for that day. */
export async function saveWeighIn(weighIn: WeighIn): Promise<void> {
  await (await getDb()).put('weighIns', weighIn)
}

export async function deleteWeighIn(day: string): Promise<void> {
  await (await getDb()).delete('weighIns', day)
}

export async function getGoalWeight(): Promise<number | null> {
  return ((await (await getDb()).get('meta', 'goalWeight')) as number | undefined) ?? null
}

export async function saveGoalWeight(pounds: number): Promise<void> {
  await (await getDb()).put('meta', pounds, 'goalWeight')
}

export async function getWater(day: string): Promise<number> {
  return (await (await getDb()).get('water', day))?.ml ?? 0
}

/** Adds water, or takes it away with a negative number. Quick taps all count. */
export async function addWater(day: string, by: number): Promise<void> {
  const tx = (await getDb()).transaction('water', 'readwrite')
  const ml = changeWater((await tx.store.get(day))?.ml ?? 0, by)
  await Promise.all([ml > 0 ? tx.store.put({ day, ml }) : tx.store.delete(day), tx.done])
}

export async function getWaterGoal(): Promise<number | null> {
  return ((await (await getDb()).get('meta', 'waterGoal')) as number | undefined) ?? null
}

/** Saves the day's total and the goal together. */
export async function saveWater({ day, ml }: WaterDay, goal: number | null): Promise<void> {
  const tx = (await getDb()).transaction(['meta', 'water'], 'readwrite')
  const meta = tx.objectStore('meta')
  const water = tx.objectStore('water')
  await Promise.all([
    ml > 0 ? water.put({ day, ml }) : water.delete(day),
    goal === null ? meta.delete('waterGoal') : meta.put(goal, 'waterGoal'),
    tx.done,
  ])
}

export async function getMeals(): Promise<Meal[]> {
  return (await getDb()).getAll('meals')
}

export async function saveMeal(meal: Meal): Promise<void> {
  await (await getDb()).put('meals', meal)
}

export async function deleteMeal(id: string): Promise<void> {
  await (await getDb()).delete('meals', id)
}

/** Adds a whole meal to the diary: every food, or none. */
export async function logMeal(entries: Entry[], meal: Meal): Promise<void> {
  const tx = (await getDb()).transaction(['entries', 'meals'], 'readwrite')
  await Promise.all([
    ...entries.map((entry) => tx.objectStore('entries').put(entry)),
    tx.objectStore('meals').put(meal),
    tx.done,
  ])
}

export async function deleteEntries(ids: string[]): Promise<void> {
  const tx = (await getDb()).transaction('entries', 'readwrite')
  await Promise.all([...ids.map((id) => tx.store.delete(id)), tx.done])
}

export async function deleteFood(id: string): Promise<void> {
  await (await getDb()).delete('foods', id)
}

/** Adds to the diary and remembers the food, together. */
export async function logFood(entry: Entry, food: Food): Promise<void> {
  const tx = (await getDb()).transaction(['entries', 'foods'], 'readwrite')
  await Promise.all([
    tx.objectStore('entries').put(entry),
    tx.objectStore('foods').put(food),
    tx.done,
  ])
}

export async function deleteEntry(id: string): Promise<void> {
  await (await getDb()).delete('entries', id)
}

export async function getAllData(): Promise<BackupData> {
  const tx = (await getDb()).transaction(['meta', 'entries', 'foods', 'meals', 'weighIns', 'water'])
  const [targets, entries, foods, meals, weighIns, goalWeight, checkIn, water, waterGoal] = await Promise.all([
    tx.objectStore('meta').get('targets') as Promise<Targets | undefined>,
    tx.objectStore('entries').getAll(),
    tx.objectStore('foods').getAll(),
    tx.objectStore('meals').getAll(),
    tx.objectStore('weighIns').getAll(),
    tx.objectStore('meta').get('goalWeight') as Promise<number | undefined>,
    tx.objectStore('meta').get('checkIn') as Promise<CheckInRecord | undefined>,
    tx.objectStore('water').getAll(),
    tx.objectStore('meta').get('waterGoal') as Promise<number | undefined>,
    tx.done,
  ])
  return {
    targets: targets ?? null, entries, foods, meals, weighIns, goalWeight: goalWeight ?? null, checkIn: checkIn ?? NO_RECORD,
    water, waterGoal: waterGoal ?? null,
  }
}

/** Replaces everything with a backup. If any part fails, nothing changes. */
export async function restoreBackup(backup: Backup): Promise<void> {
  const tx = (await getDb()).transaction(['meta', 'entries', 'foods', 'meals', 'weighIns', 'water'], 'readwrite')
  const meta = tx.objectStore('meta')
  const entries = tx.objectStore('entries')
  const foods = tx.objectStore('foods')
  const meals = tx.objectStore('meals')
  const weighIns = tx.objectStore('weighIns')
  const water = tx.objectStore('water')
  // Any failed write cancels the whole transaction, and tx.done reports it.
  const queue = (write: Promise<unknown>) => void write.catch(() => {})
  try {
    queue(entries.clear())
    for (const entry of backup.entries) queue(entries.put(entry))
    queue(foods.clear())
    for (const food of backup.foods) queue(foods.put(food))
    queue(meals.clear())
    for (const meal of backup.meals) queue(meals.put(meal))
    queue(weighIns.clear())
    for (const weighIn of backup.weighIns) queue(weighIns.put(weighIn))
    queue(backup.goalWeight === null ? meta.delete('goalWeight') : meta.put(backup.goalWeight, 'goalWeight'))
    queue(meta.put(backup.checkIn, 'checkIn'))
    queue(water.clear())
    for (const waterDay of backup.water) queue(water.put(waterDay))
    queue(backup.waterGoal === null ? meta.delete('waterGoal') : meta.put(backup.waterGoal, 'waterGoal'))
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
  const tx = (await getDb()).transaction(['meta', 'entries', 'weighIns', 'water'])
  const meta = tx.objectStore('meta')
  const [lastBackupDay, snoozedDay, firstFood, firstWeight, firstWater] = await Promise.all([
    meta.get('lastBackupDay') as Promise<string | undefined>,
    meta.get('backupSnoozedDay') as Promise<string | undefined>,
    tx.objectStore('entries').index('day').openKeyCursor(),
    tx.objectStore('weighIns').openKeyCursor(),
    tx.objectStore('water').openKeyCursor(),
  ])
  const firstDays = [firstFood?.key, firstWeight?.key, firstWater?.key].filter((d) => d !== undefined)
  return { lastBackupDay, snoozedDay, firstEntryDay: firstDays.sort()[0] }
}

export async function markBackedUp(day: string): Promise<void> {
  await (await getDb()).put('meta', day, 'lastBackupDay')
}

export async function snoozeBackup(day: string): Promise<void> {
  await (await getDb()).put('meta', day, 'backupSnoozedDay')
}
