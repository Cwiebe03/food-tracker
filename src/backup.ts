import { type Entry, type Nutrients, NUTRIENTS, type Targets } from './nutrition'

/** Raise this when the file layout changes, and keep reading the older ones. */
export const BACKUP_FORMAT = 1
export const REMIND_AFTER_DAYS = 7

export interface BackupData {
  targets: Targets | null
  entries: Entry[]
}
export interface Backup extends BackupData {
  /** The diary day the backup was made, as YYYY-MM-DD. */
  day: string
}

/** A problem worth showing to the person, in plain words. */
export class BackupError extends Error {}

export function createBackup(data: BackupData, day: string): string {
  return JSON.stringify(
    { app: 'food-tracker', format: BACKUP_FORMAT, day, targets: data.targets, entries: data.entries },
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

function readEntry(v: unknown): Entry | undefined {
  if (!isObject(v) || !isObject(v.per)) return undefined
  const { id, day, loggedAt, name, basis, amount, per, source } = v
  if (typeof id !== 'string' || !id || typeof name !== 'string' || !name || !isDay(day)) return undefined
  if (!isNumber(loggedAt) || !isNumber(amount) || amount <= 0) return undefined
  if ((basis !== 'serving' && basis !== '100g') || source !== 'manual') return undefined
  // A missing value must be written as null. Anything else is damage, not "not known".
  if (!NUTRIENTS.every((n) => per[n] === null || (isNumber(per[n]) && per[n] >= 0))) return undefined
  const { calories, protein, fat, carbs } = per as unknown as Nutrients
  return { id, day, loggedAt, name, basis, amount, per: { calories, protein, fat, carbs }, source }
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
  if (file.format !== BACKUP_FORMAT || !isDay(file.day) || !Array.isArray(file.entries)) throw damaged
  const targets = file.targets === null ? null : readTargets(file.targets)
  if (targets === undefined) throw damaged
  const entries = file.entries.map((v) => {
    const entry = readEntry(v)
    if (!entry) throw damaged
    return entry
  })
  if (new Set(entries.map((e) => e.id)).size !== entries.length) throw damaged
  return { day: file.day, targets, entries }
}

export interface BackupStatus {
  lastBackupDay?: string
  /** The oldest day with food logged. Counts as the start when there's no backup yet. */
  firstEntryDay?: string
  /** The day "Later" was tapped. Hides the reminder for the rest of that day. */
  snoozedDay?: string
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)
}

export function isBackupDue(status: BackupStatus, today: string): boolean {
  if (!status.firstEntryDay || status.snoozedDay === today) return false
  return daysBetween(status.lastBackupDay ?? status.firstEntryDay, today) >= REMIND_AFTER_DAYS
}
