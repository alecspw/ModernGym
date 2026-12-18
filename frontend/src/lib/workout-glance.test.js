import { describe, it, expect } from 'vitest'
import { lastTimeChips, fillFromLast, canFill, workRestSplit } from './workout-glance.js'

describe('lastTimeChips', () => {
  it('numbers work sets and marks drops', () => {
    const c = lastTimeChips({ sets: [{ w: 90, r: 8 }, { w: 90, r: 8, kind: 'dropset', drops: [{ w: 70, r: 6 }] }] })
    expect(c.map(x => x.label)).toEqual(['1', '2', 'D1'])
    expect(c[2]).toMatchObject({ w: 70, r: 6, drop: true })
  })
  it('is empty without a last session', () => expect(lastTimeChips(null)).toEqual([]))
})

describe('fillFromLast', () => {
  const last = { sets: [{ w: 90, r: 8 }, { w: 67.5, r: 8 }] }
  it('fills open work sets, skips warm-ups and done ones', () => {
    const sets = [{ w: 20, r: 10, warmup: true }, { w: 80, r: 5, done: true }, { w: 0, r: 0 }]
    const out = fillFromLast(sets, last)
    expect(out[0]).toBe(sets[0])
    expect(out[1]).toBe(sets[1])
    expect(out[2]).toMatchObject({ w: 67.5, r: 8 })
  })
  it('returns the same array when nothing changes', () => {
    const sets = [{ w: 90, r: 8 }, { w: 67.5, r: 8 }]
    expect(fillFromLast(sets, last)).toBe(sets)
    expect(canFill(sets, last)).toBe(false)
  })
})

describe('workRestSplit', () => {
  it('counts gaps between ticks as rest, capped', () => {
    const A = { start: 0, entries: [{ sets: [{ done: true, at: 60000 }, { done: true, at: 180000 }, { done: true, at: 1380000 }] }] }
    const s = workRestSplit(A, 1500000)
    expect(s.total).toBe(1500000)
    expect(s.rest).toBe(120000 + 600000)
    expect(s.work).toBe(1500000 - 720000)
  })
})
