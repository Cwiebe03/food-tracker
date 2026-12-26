import { addDays, daysBetween } from './day'
import type { Targets } from './nutrition'
import type { WeighIn } from './weight'

export const MIN_WEIGH_INS = 3
export const SLOW_POUNDS = 0.5
export const FAST_POUNDS = 2.5
export const STEP_CALORIES = 150
export const MIN_CALORIES = 2000
/** The first weeks are mostly water weight, so week 4 against week 3 is the first comparison. */
export const FIRST_COMPARED_WEEK = 4
export const WAIT_DAYS = 14
const CALORIES_PER_CARB_GRAM = 4

/** What the app remembers between check-ins. */
export interface CheckInRecord {
  /** The day the calorie target last changed, by a check-in or by hand. */
  changedDay: string | null
  /** The last check-in answered, by the Monday of the week it was about. */
  answer: { week: string; accepted: boolean } | null
}
export const NO_RECORD: CheckInRecord = { changedDay: null, answer: null }

export type Advice =
  | { kind: 'steady' | 'one slow week' | 'at goal' | 'at minimum' | 'too soon' }
  | { kind: 'less' | 'more'; targets: Targets }

export type CheckIn =
  | { status: 'none' }
  | { status: 'starting'; readyOn: string }
  | { status: 'too few'; lastWeek: number; weekBefore: number }
  | { status: 'ready'; week: string; before: number; after: number; lost: number; advice: Advice }

/** Weeks run Monday to Sunday. */
export function mondayOf(day: string): string {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay() // Sunday is 0
  return addDays(day, -((weekday + 6) % 7))
}

function weekOf(list: WeighIn[], monday: string) {
  const sunday = addDays(monday, 6)
  const inside = list.filter((w) => w.day >= monday && w.day <= sunday)
  const enough = inside.length >= MIN_WEIGH_INS
  return { count: inside.length, average: enough ? inside.reduce((sum, w) => sum + w.pounds, 0) / inside.length : null }
}

/** Moves calories to the new number, taking the difference from carbs only. */
export function withCalories(targets: Targets, calories: number): Targets {
  const carbs = Math.max(1, Math.round(targets.carbs + (calories - targets.calories) / CALORIES_PER_CARB_GRAM))
  return { ...targets, calories, carbs }
}

interface Input {
  weighIns: WeighIn[]
  targets: Targets
  goal: number | null
  record: CheckInRecord
  today: string
}

/** Looks at the last finished week. Only suggests: nothing changes until the owner says yes. */
export function checkIn({ weighIns, targets, goal, record, today }: Input): CheckIn {
  if (weighIns.length === 0) return { status: 'none' }
  const firstWeek = mondayOf(weighIns.reduce((a, w) => (w.day < a ? w.day : a), weighIns[0]!.day))
  const readyOn = addDays(firstWeek, FIRST_COMPARED_WEEK * 7)
  if (today < readyOn) return { status: 'starting', readyOn }

  const week = addDays(mondayOf(today), -7)
  const last = weekOf(weighIns, week)
  const previous = weekOf(weighIns, addDays(week, -7))
  if (last.average === null || previous.average === null) {
    return { status: 'too few', lastWeek: last.count, weekBefore: previous.count }
  }

  // To the hundredth, so 0.5 isn't treated as 0.4999999.
  const lostBetween = (from: number, to: number) => Math.round((from - to) * 100) / 100
  const lost = lostBetween(previous.average, last.average)
  const ready = (advice: Advice): CheckIn => ({
    status: 'ready', week, before: previous.average!, after: last.average!, lost, advice,
  })

  if (lost > FAST_POUNDS) {
    return ready({ kind: 'more', targets: withCalories(targets, Math.max(MIN_CALORIES, targets.calories + STEP_CALORIES)) })
  }
  if (lost >= SLOW_POUNDS) return ready({ kind: 'steady' })
  if (goal !== null && last.average <= goal) return ready({ kind: 'at goal' })

  const earlier = weekOf(weighIns, addDays(week, -14))
  const weekNumber = daysBetween(firstWeek, week) / 7 + 1
  const slowBefore =
    weekNumber > FIRST_COMPARED_WEEK &&
    earlier.average !== null &&
    lostBetween(earlier.average, previous.average) < SLOW_POUNDS
  if (!slowBefore) return ready({ kind: 'one slow week' })
  if (targets.calories <= MIN_CALORIES) return ready({ kind: 'at minimum' })
  if (record.changedDay !== null && daysBetween(record.changedDay, today) < WAIT_DAYS) return ready({ kind: 'too soon' })
  return ready({ kind: 'less', targets: withCalories(targets, Math.max(MIN_CALORIES, targets.calories - STEP_CALORIES)) })
}

/** Whether to show it on the Today screen: once per finished week, until it's answered. */
export const isCheckInDue = (result: CheckIn, record: CheckInRecord) =>
  result.status === 'ready' && record.answer?.week !== result.week
