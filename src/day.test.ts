import { describe, expect, it } from 'vitest'
import { diaryDay, formatDay } from './day'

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

it('shows the day in words', () => expect(formatDay('2026-12-26')).toMatch(/Saturday.*December 26/))
