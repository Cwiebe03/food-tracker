import { describe, expect, it } from 'vitest'
import { averageOn, chartPoints, isSurprising, isWeight, lineSegments, type WeighIn, weightScale } from './weight'

const w = (day: string, pounds: number): WeighIn => ({ day, pounds })

describe('averageOn', () => {
  const week = [w('2026-06-01', 200), w('2026-06-04', 198), w('2026-06-07', 196)]
  it('averages the weigh-ins that exist, not the empty days', () => {
    expect(averageOn(week, '2026-06-07')).toEqual({ pounds: 198, count: 3 })
  })
  it('covers exactly 7 days', () => {
    expect(averageOn(week, '2026-06-08')).toEqual({ pounds: 197, count: 2 })
  })
  it('ignores later weigh-ins', () => expect(averageOn(week, '2026-06-03')).toEqual({ pounds: 200, count: 1 }))
  it('has no average without weigh-ins', () => {
    expect(averageOn([], '2026-06-07')).toBeNull()
    expect(averageOn(week, '2026-06-20')).toBeNull()
  })
  it('works across months, years and clock changes', () => {
    expect(averageOn([w('2026-12-28', 190), w('2027-01-03', 192)], '2027-01-03')!.count).toBe(2)
    expect(averageOn([w('2026-03-05', 190), w('2026-03-11', 192)], '2026-03-11')!.count).toBe(2)
  })
})

describe('the chart', () => {
  it('sorts by day and adds the average so far', () => {
    expect(chartPoints([w('2026-06-02', 198), w('2026-06-01', 200)])).toEqual([
      { day: '2026-06-01', pounds: 200, average: 200 }, { day: '2026-06-02', pounds: 198, average: 199 },
    ])
  })
  it('breaks the line after more than a week without a weigh-in', () => {
    const points = chartPoints([w('2026-06-01', 200), w('2026-06-08', 199), w('2026-06-16', 198)])
    expect(lineSegments(points).map((s) => s.length)).toEqual([2, 1])
  })
  it('always includes the goal', () => {
    const { min, max, ticks } = weightScale(chartPoints([w('2026-06-01', 200)]), 170)
    expect(min).toBeLessThan(170)
    expect(max).toBeGreaterThan(200)
    expect(ticks.length).toBeLessThanOrEqual(8)
  })
  it('works without a goal', () => expect(weightScale(chartPoints([w('2026-06-01', 200)]), null).min).toBeLessThan(200))
})

describe('checking what was typed', () => {
  it('accepts sensible weights only', () => {
    expect([49, 50, 1000, 1001, null].map(isWeight)).toEqual([false, true, true, false, false])
  })
  it('questions a big jump from the nearest day', () => {
    const list = [w('2026-01-01', 230), w('2026-06-01', 200)]
    expect(isSurprising(list, w('2026-06-02', 100))).toBe(true)
    expect(isSurprising(list, w('2026-06-02', 203))).toBe(false)
    expect(isSurprising([], w('2026-06-02', 100))).toBe(false)
    expect(isSurprising([w('2026-06-02', 100)], w('2026-06-02', 200))).toBe(false)
  })
})
