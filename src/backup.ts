import { type CheckInRecord, NO_RECORD } from './checkIn'
import { daysBetween } from './day'
import type { Food, Portion } from './foods'
import { type Meal, toItem } from './meals'
import { BASES, type Entry, type Nutrient, type Nutrients, NUTRIENTS, SOURCES, type Targets } from './nutrition'
import { isWaterAmount, isWaterGoal, type WaterDay } from './water'
import { isWeight, type WeighIn } from './weight'

/**
 * Raise this when the file layout changes, and keep reading the older ones.
 * 1: targets and entries. 2: adds foods. 3: adds packaged foods, ml and estimates. 4: adds meals. 5: adds weight.
 * 6: adds the weekly check-in. 7: adds water.
 */
export const BACKUP_FORMAT = 7
export const REMIND_AFTER_DAYS = 7

export interface BackupData {
  targets: Targets | null
  entries: Entry[]
  foods: Food[]
  meals: Meal[]
  weighIns: WeighIn[]
  goalWeight: number | null
  checkIn: CheckInRecord
  water: WaterDay[]
  /** In ml. */
  waterGoal: number | null
}
export interface Backup extends BackupData {
  /** The diary day the backup was made, as YYYY-MM-DD. */
  day: string
}

/** A problem worth showing to the person, in plain words. */
export class BackupError extends Error {}

export function createBackup(data: BackupData, day: string): string {
  return JSON.stringify(
    {
      app: 'food-tracker',
      format: BACKUP_FORMAT,
      day,
      targets: data.targets,
      entries: data.entries,
      foods: data.foods,
      meals: data.meals,
      weighIns: data.weighIns,
      goalWeight: data.goalWeight,
      checkIn: data.checkIn,
      water: data.water,
      waterGoal: data.waterGoal,
    },
    null,
    2,
  )
}

export const backupFileName = (day: string) => `food-tracker-backup-${day}.json`

type Fields = Record<string, unknown>
const isObject = (v: unknown): v is Fields => typeof v === 'object' && v !== null && !Array.isArray(v)
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

function isDay(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  const date = new Date(`${v}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(v)
}

function readTargets(v: unknown): Targets | undefined {
  if (!isObject(v) || !NUTRIENTS.every((n) => isNumber(v[n]) && v[n] > 0)) return undefined
  const { calories, protein, fat, carbs } = v as unknown as Targets
  return { calories, protein, fat, carbs }
}

/** A missing value must be written as null. Anything else is damage, not "not known". */
function readPer(v: unknown): Nutrients | undefined {
  if (!isObject(v) || !NUTRIENTS.every((n) => v[n] === null || (isNumber(v[n]) && v[n] >= 0))) return undefined
  const { calories, protein, fat, carbs } = v as unknown as Nutrients
  return { calories, protein, fat, carbs }
}

const isText = (v: unknown): v is string => typeof v === 'string' && v !== ''
const isPositive = (v: unknown): v is number => isNumber(v) && v > 0

/** undefined = not there, null = damaged. */
function readEstimated(v: unknown): Nutrient[] | undefined | null {
  if (v === undefined) return undefined
  return Array.isArray(v) && v.every((n): n is Nutrient => NUTRIENTS.includes(n as Nutrient)) ? v : null
}

function readEntry(v: unknown): Entry | undefined {
  if (!isObject(v)) return undefined
  const { id, day, loggedAt, name, amount, foodId, portion } = v
  const basis = BASES.find((b) => b === v.basis)
  const estimated = readEstimated(v.estimated)
  const per = readPer(v.per)
  const source = SOURCES.find((s) => s === v.source)
  if (!isText(id) || !isText(name) || !isDay(day) || !isNumber(loggedAt) || !isPositive(amount)) return undefined
  if (!basis || !source || !per || estimated === null) return undefined
  const entry: Entry = { id, day, loggedAt, name, basis, amount, per, source, ...(estimated && { estimated }) }
  if (foodId !== undefined) {
    if (!isText(foodId)) return undefined
    entry.foodId = foodId
  }
  if (portion !== undefined) {
    if (!isObject(portion) || !isText(portion.name) || !isPositive(portion.count)) return undefined
    entry.portion = { name: portion.name, count: portion.count }
  }
  return entry
}

function readWeighIn(v: unknown): WeighIn | undefined {
  if (!isObject(v) || !isDay(v.day) || !isNumber(v.pounds) || !isWeight(v.pounds)) return undefined
  return { day: v.day, pounds: v.pounds }
}

function readWater(v: unknown): WaterDay | undefined {
  if (!isObject(v) || !isDay(v.day) || !isNumber(v.ml) || !isWaterAmount(v.ml)) return undefined
  return { day: v.day, ml: v.ml }
}

function readCheckIn(v: unknown): CheckInRecord | undefined {
  if (!isObject(v) || !(v.changedDay === null || isDay(v.changedDay))) return undefined
  const { changedDay, answer } = v
  if (answer === null) return { changedDay, answer }
  if (!isObject(answer) || !isDay(answer.week) || typeof answer.accepted !== 'boolean') return undefined
  return { changedDay, answer: { week: answer.week, accepted: answer.accepted } }
}

function readMeal(v: unknown): Meal | undefined {
  if (!isObject(v) || !isText(v.id) || !isText(v.name) || !Array.isArray(v.items) || v.items.length === 0) return undefined
  if (v.lastUsed !== null && !isNumber(v.lastUsed)) return undefined
  // An item is an entry without its id and day, so check it the same way.
  const items = v.items.map((item) => readEntry(isObject(item) && { ...item, id: '-', day: '2000-01-01', loggedAt: 0 }))
  if (!items.every((item) => item !== undefined)) return undefined
  return { id: v.id, name: v.name, items: items.map(toItem), lastUsed: v.lastUsed }
}

function readFood(v: unknown): Food | undefined {
  if (!isObject(v) || !Array.isArray(v.portions)) return undefined
  const { id, source, name, favourite, lastUsed, lastAmount, correction } = v
  const per = readPer(v.per)
  const portions = v.portions as unknown[]
  const basis = BASES.find((b) => b === v.basis)
  const estimated = readEstimated(v.estimated)
  if (!isText(id) || !isText(name) || !per || typeof favourite !== 'boolean') return undefined
  if ((source !== 'cnf' && source !== 'off' && source !== 'manual') || !basis || estimated === null) return undefined
  if (lastUsed !== null && !isNumber(lastUsed)) return undefined
  if (!portions.every((p): p is Fields & Portion => isObject(p) && isText(p.name) && isPositive(p.grams))) return undefined
  const food: Food = {
    id, source, name, basis, per, favourite, lastUsed,
    portions: portions.map((p) => ({ name: p.name, grams: p.grams })),
    ...(estimated && { estimated }),
  }
  if (correction !== undefined) {
    const fixed = isObject(correction) ? readPer(correction.per) : undefined
    if (!isObject(correction) || !isText(correction.name) || !fixed) return undefined
    food.correction = { name: correction.name, per: fixed }
  }
  if (lastAmount !== undefined) {
    if (!isObject(lastAmount) || !isPositive(lastAmount.amount)) return undefined
    if (lastAmount.portion !== null && !isText(lastAmount.portion)) return undefined
    food.lastAmount = { amount: lastAmount.amount, portion: lastAmount.portion }
  }
  return food
}

/** Checks the whole file first, so a damaged backup is never partly imported. */
export function readBackup(text: string): Backup {
  let file: unknown
  try {
    file = JSON.parse(text)
  } catch {
    throw new BackupError('That file isn’t a Food Tracker backup.')
  }
  if (!isObject(file) || file.app !== 'food-tracker') {
    throw new BackupError('That file isn’t a Food Tracker backup.')
  }
  if (isNumber(file.format) && file.format > BACKUP_FORMAT) {
    throw new BackupError('That backup is from a newer version of the app. Update the app, then try again.')
  }
  const damaged = new BackupError('That backup is damaged, so it can’t be used.')
  if (![1, 2, 3, 4, 5, 6, 7].includes(file.format as number) || !isDay(file.day)) throw damaged
  const targets = file.targets === null ? null : readTargets(file.targets)
  if (targets === undefined) throw damaged
  const readList = <T>(list: unknown, read: (v: unknown) => T | undefined, key: (item: T) => string): T[] => {
    if (!Array.isArray(list)) throw damaged
    const items = list.map((v) => {
      const item = read(v)
      if (!item) throw damaged
      return item
    })
    if (new Set(items.map(key)).size !== items.length) throw damaged
    return items
  }
  const byId = (item: { id: string }) => item.id
  const format = file.format as number
  const goalWeight = format < 5 ? null : file.goalWeight
  if (goalWeight !== null && !(isNumber(goalWeight) && isWeight(goalWeight))) throw damaged
  const checkIn = format < 6 ? NO_RECORD : readCheckIn(file.checkIn)
  if (!checkIn) throw damaged
  const waterGoal = format < 7 ? null : file.waterGoal
  if (waterGoal !== null && !(isNumber(waterGoal) && isWaterGoal(waterGoal))) throw damaged
  return {
    day: file.day,
    targets,
    entries: readList(file.entries, readEntry, byId),
    foods: file.format === 1 ? [] : readList(file.foods, readFood, byId),
    meals: format < 4 ? [] : readList(file.meals, readMeal, byId),
    weighIns: format < 5 ? [] : readList(file.weighIns, readWeighIn, (w) => w.day),
    goalWeight,
    checkIn,
    water: format < 7 ? [] : readList(file.water, readWater, (w) => w.day),
    waterGoal,
  }
}

export interface BackupStatus {
  lastBackupDay?: string
  /** The oldest day with food, water or a weight logged. Counts as the start when there's no backup yet. */
  firstEntryDay?: string
  /** The day "Later" was tapped. Hides the reminder for the rest of that day. */
  snoozedDay?: string
}

export function isBackupDue(status: BackupStatus, today: string): boolean {
  if (!status.firstEntryDay || status.snoozedDay === today) return false
  return daysBetween(status.lastBackupDay ?? status.firstEntryDay, today) >= REMIND_AFTER_DAYS
}
