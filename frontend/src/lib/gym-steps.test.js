import { describe, it, expect } from 'vitest'
import { stepWindows } from './gym-steps.js'

const lift = { id: '0025', target: { mode: 'reps' }, sets: [{ w: 60, r: 8, done: true, at: 100e3 }] }
const run = (at, min) => ({ id: '3666', target: { mode: 'cardio' }, sets: [{ min, speed: 10, done: true, at }] })
const mk = (entries, extra = {}) => ({ start: 0 + 1000, end: 3_601_000, entries, ...extra })
const MIN = 60e3

describe('stepWindows', () => {
  it('a plain gym session is one window', () => {
    expect(stepWindows(mk([lift]))).toEqual([[1000, 3_601_000]])
  })
  it('cuts one treadmill block out of the middle', () => {
    expect(stepWindows(mk([lift, run(1_800_000, 10)]))).toEqual([[1000, 1_200_000], [1_800_000, 3_601_000]])
  })
  it('a cardio-only session has none', () => {
    expect(stepWindows(mk([run(1_800_000, 10)]))).toEqual([])
  })
  it('overlapping cardio rows are merged', () => {
    const e = { id: '3666', target: { mode: 'cardio' }, sets: [{ min: 10, speed: 8, done: true, at: 20 * MIN }, { min: 10, speed: 8, done: true, at: 25 * MIN }] }
    expect(stepWindows(mk([lift, e]))).toEqual([[1000, 10 * MIN], [25 * MIN, 3_601_000]])
  })
  it('a row reaching past the session start is clipped', () => {
    expect(stepWindows(mk([lift, run(5 * MIN, 30)]))).toEqual([[5 * MIN, 3_601_000]])
  })
  it('rows without a stamp, or a session without times, cut nothing', () => {
    const e = { id: '3666', target: { mode: 'cardio' }, sets: [{ min: 10, speed: 8, done: true }] }
    expect(stepWindows(mk([lift, e]))).toEqual([[1000, 3_601_000]])
    expect(stepWindows({ entries: [lift] })).toEqual([])
    expect(stepWindows(null)).toEqual([])
  })
})
