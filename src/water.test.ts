import { expect, it } from 'vitest'
import { changeWater, formatLitres, readAmount, readGoal } from './water'

it('shows litres without extra zeros', () => {
  expect([0, 250, 1250, 2000].map(formatLitres)).toEqual(['0 L', '0.25 L', '1.25 L', '2 L'])
})
it('adds and takes away without going below zero', () => {
  expect([changeWater(500, 250), changeWater(500, -500), changeWater(100, -250), changeWater(19_900, 500)]).toEqual([750, 0, 0, 20_000])
})
it('reads the amount in ml', () => {
  expect(['750', '', '0', '20001', 'lots'].map(readAmount)).toEqual([750, 0, 0, undefined, undefined])
})
it('reads the goal in litres, and refuses ml typed by mistake', () => {
  expect(['2', '2,5', '', '2000', '0.1', 'x'].map(readGoal)).toEqual([2000, 2500, null, undefined, undefined, undefined])
})
