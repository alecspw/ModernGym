import { describe, expect, it } from 'vitest'
import { restGaps, restReport } from './rest-taken.js'

const T0 = Date.UTC(2026, 11, 1, 17)
const set = (atSec, extra = {}) => ({ w: 60, r: 8, done: true, at: T0 + atSec * 1000, ...extra })
const wo = (entries, start = T0) => ({ start, end: start + 3600e3, entries })

describe('restGaps', () => {
  it('measures the gap between sets of the same exercise', () => {
    const w = wo([{ id: 'squat', sets: [set(60), set(180), set(330)] }])
    expect(restGaps(w).map(g => g.sec)).toEqual([120, 150])
  })
  it('leaves out supersets, warm-ups, undone sets, batch ticks and long breaks', () => {
    const w = wo([
      { id: 'a', sets: [set(0, { warmup: true }), set(60), set(200), set(205), set(2000), set(2100, { done: false })] },
      { id: 'b', sets: [set(130)] },
    ])
    // 60 -> 130 is b's, 130 -> 200 switches back, 200 -> 205 is a batch tick, 205 -> 2000 a break
    expect(restGaps(w)).toEqual([])
  })
  it('takes a timed set off the gap', () => {
    const w = wo([{ id: 'plank', sets: [set(60, { sec: 45, r: 0 }), set(200, { sec: 45, r: 0 })] }])
    expect(restGaps(w)[0].sec).toBe(95)
  })
  it('has nothing for a workout without tick times', () => {
    expect(restGaps(wo([{ id: 'a', sets: [{ w: 60, r: 8, done: true }, { w: 60, r: 8, done: true }] }]))).toEqual([])
    expect(restGaps(null)).toEqual([])
  })
})

describe('restReport', () => {
  const S = {
    restSec: 90, restCompoundSec: 0,
    workouts: [
      wo([{ id: 'curl', sets: [set(0), set(120), set(240), set(360)] }]),
      wo([{ id: 'row', target: { restSec: 180 }, sets: [set(0), set(150), set(300)] }], T0 + 864e5),
    ],
  }
  it('compares the median rest with the plan, by exercise', () => {
    const { rows, ratio } = restReport(S, 0)
    expect(rows).toEqual([{ id: 'curl', taken: 120, planned: 90, n: 3 }])
    expect(ratio).toBeCloseTo(1.33, 2)
  })
  it('counts only workouts from the window, and needs enough rests', () => {
    expect(restReport(S, T0 + 864e5).rows).toEqual([])
    expect(restReport(S, T0 + 864e5, 2).rows).toEqual([{ id: 'row', taken: 150, planned: 180, n: 2 }])
    expect(restReport({ workouts: [] }).ratio).toBeNull()
  })
})
