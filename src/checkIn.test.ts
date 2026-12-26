import { describe, expect, it } from 'vitest'
import { type CheckInRecord, checkIn, isCheckInDue, mondayOf, NO_RECORD, withCalories } from './checkIn'
import { addDays } from './day'

const START = '2026-06-01' // a Monday
const targets = { calories: 2400, protein: 150, fat: 70, carbs: 290 }

/** One average per week, in order. null = too few weigh-ins that week. */
const weeks = (...averages: (number | null)[]) =>
  averages.flatMap((average, i) => {
    const monday = addDays(START, i * 7)
    if (average === null) return [{ day: monday, pounds: 200 }, { day: addDays(monday, 6), pounds: 200 }]
    return [[0, 1], [3, -1], [6, 0]].map(([d, off]) => ({ day: addDays(monday, d!), pounds: average + off! }))
  })
/** The Monday after that many weeks. */
const after = (n: number) => addDays(START, n * 7)
const run = (averages: (number | null)[], more: object = {}) =>
  checkIn({ weighIns: weeks(...averages), targets, goal: null, record: NO_RECORD, today: after(averages.length), ...more })
const advice = (averages: (number | null)[], more: object = {}) => {
  const result = run(averages, more)
  return result.status === 'ready' ? result.advice : result.status
}
const changed = (changedDay: string): { record: CheckInRecord } => ({ record: { changedDay, answer: null } })

describe('weeks', () => {
  it('run Monday to Sunday', () => {
    expect(['2026-06-01', '2026-06-04', '2026-06-07', '2026-06-08'].map(mondayOf)).toEqual([START, START, START, '2026-06-08'])
    expect(mondayOf('2027-01-01')).toBe('2026-12-28')
  })
  it('compares week 4 with week 3 first', () => {
    expect(run([])).toEqual({ status: 'none' })
    expect(run([200, 199, 198])).toEqual({ status: 'starting', readyOn: after(4) })
    expect(run([200, 199, 198, 197], { today: addDays(after(4), -1) }).status).toBe('starting')
    expect(run([200, 199, 198, 197])).toMatchObject({ status: 'ready', week: after(3), before: 198, after: 197, lost: 1 })
  })
  it('counts the first week from the first weigh-in, even mid-week', () => {
    const weighIns = weeks(200, 199, 198, 197).slice(2)
    expect(checkIn({ weighIns, targets, goal: null, record: NO_RECORD, today: after(4) }).status).toBe('ready')
  })
  it('ignores the unfinished week', () => {
    expect(run([200, 199, 198, 197, 150], { today: addDays(after(4), 6) })).toMatchObject({ after: 197 })
  })
  it('needs 3 weigh-ins in both weeks', () => {
    expect(run([200, 199, 198, null])).toEqual({ status: 'too few', lastWeek: 2, weekBefore: 3 })
    expect(run([200, 199, null, 197])).toEqual({ status: 'too few', lastWeek: 3, weekBefore: 2 })
  })
})

describe('eating less', () => {
  it('needs two slow weeks in a row', () => {
    expect(advice([200, 199, 198, 197, 196.8])).toEqual({ kind: 'one slow week' })
    expect(advice([200, 199, 198, 197.8, 197.6])).toEqual({ kind: 'less', targets: { ...targets, calories: 2250, carbs: 253 } })
  })
  it('counts gaining as slow', () => expect(advice([200, 199, 198, 198.4, 199])).toMatchObject({ kind: 'less' }))
  it('never judges weeks 1 to 3', () => expect(advice([200, 200, 200, 200])).toEqual({ kind: 'one slow week' }))
  it('does not guess about a week without enough weigh-ins', () => {
    expect(advice([200, 199, null, 198, 198])).toEqual({ kind: 'one slow week' })
  })
  it('treats exactly 0.5 as on track', () => {
    expect(advice([200, 199, 198, 197.9, 197.4])).toEqual({ kind: 'steady' })
    expect(advice([200, 199, 198, 197.9, 197.41])).toMatchObject({ kind: 'less' })
  })
  it('never goes below 2,000', () => {
    const slow = [200, 199, 198, 198, 198]
    expect(advice(slow, { targets: { ...targets, calories: 2100 } })).toMatchObject({ kind: 'less', targets: { calories: 2000, carbs: 265 } })
    expect(advice(slow, { targets: { ...targets, calories: 2000 } })).toEqual({ kind: 'at minimum' })
    expect(advice(slow, { targets: { ...targets, calories: 1800 } })).toEqual({ kind: 'at minimum' })
  })
  it('waits two weeks after a change', () => {
    const slow = [200, 199, 198, 198, 198]
    expect(advice(slow, changed(addDays(after(5), -13)))).toEqual({ kind: 'too soon' })
    expect(advice(slow, changed(addDays(after(5), -14)))).toMatchObject({ kind: 'less' })
  })
  it('stops at the goal', () => {
    expect(advice([200, 199, 198, 198, 198], { goal: 198 })).toEqual({ kind: 'at goal' })
    expect(advice([200, 199, 198, 198, 198], { goal: 197 })).toMatchObject({ kind: 'less' })
  })
})

describe('eating more', () => {
  it('starts above 2.5, after a single week', () => {
    expect(advice([200, 199, 198, 195.5])).toEqual({ kind: 'steady' })
    expect(advice([200, 199, 198, 195.49])).toEqual({ kind: 'more', targets: { ...targets, calories: 2550, carbs: 328 } })
  })
  it('does not wait after a change', () => {
    expect(advice([200, 199, 198, 195], changed(addDays(after(4), -1)))).toMatchObject({ kind: 'more' })
  })
  it('never suggests a number below 2,000', () => {
    expect(advice([200, 199, 198, 195], { targets: { ...targets, calories: 1700 } })).toMatchObject({ targets: { calories: 2000 } })
  })
})

it('takes the change from carbs only', () => {
  expect(withCalories(targets, 2250)).toEqual({ calories: 2250, protein: 150, fat: 70, carbs: 253 })
})

it('shows each check-in until it is answered', () => {
  const result = run([200, 199, 198, 197])
  expect(isCheckInDue(result, NO_RECORD)).toBe(true)
  expect(isCheckInDue(result, { changedDay: null, answer: { week: after(3), accepted: false } })).toBe(false)
  expect(isCheckInDue(result, { changedDay: null, answer: { week: after(2), accepted: true } })).toBe(true)
  expect(isCheckInDue({ status: 'none' }, NO_RECORD)).toBe(false)
})
