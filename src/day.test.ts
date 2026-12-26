import { describe, expect, it } from 'vitest'
import { addDays, diaryDay, formatDay, formatDayTitle } from './day'

describe('diaryDay', () => {
  it('counts 3:59 a.m. toward the previous day', () => {
    expect(diaryDay(new Date(2026, 5, 10, 3, 59))).toBe('2026-06-09')
  })
  it('starts the new day at 4:00 a.m.', () => {
    expect(diaryDay(new Date(2026, 5, 10, 4, 0))).toBe('2026-06-10')
  })
  it('keeps late evening on the same day', () => {
    expect(diaryDay(new Date(2026, 5, 10, 23, 59))).toBe('2026-06-10')
  })
  it('crosses month and year ends', () => {
    expect(diaryDay(new Date(2027, 0, 1, 1, 0))).toBe('2026-12-31')
    expect(diaryDay(new Date(2028, 2, 1, 1, 0))).toBe('2028-02-29')
  })
})

it('moves by one day across months, years and clock changes', () => {
  expect(['2026-03-01', '2027-01-01', '2026-03-09', '2026-11-02'].map((d) => addDays(d, -1))).toEqual(['2026-02-28', '2026-12-31', '2026-03-08', '2026-11-01'])
  expect(addDays('2026-10-31', 1)).toBe('2026-11-01')
})

it('adds the year only when it is a different one', () => {
  expect(formatDayTitle('2026-12-25', '2026-12-26')).not.toMatch(/2026/)
  expect(formatDayTitle('2026-12-31', '2027-01-01')).toMatch(/December 31, 2026/)
})

it('shows the day in words', () => expect(formatDay('2026-12-26')).toMatch(/Saturday.*December 26/))
