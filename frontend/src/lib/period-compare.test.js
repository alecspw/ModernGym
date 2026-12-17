import { describe, expect, it } from 'vitest'
import { comparePeriods, rangeOf, before, blocksOf } from './period-compare.ts'
import { setDeloadEvery } from './deload-cycle.js'
import { TODAY, BENCH, ASSISTED, wo, rows, stateOf, back } from './analytics-e.fixtures.js'

const row = (c, k) => c.rows.find(r => r.key === k)

describe('ranges', () => {
  it('the previous range is the same length right before', () => {
    const r = rangeOf(TODAY, 7)
    expect(r).toEqual({ from: '2026-12-10', to: TODAY, days: 7 })
    expect(before(r)).toEqual({ from: '2026-12-03', to: '2026-12-09', days: 7 })
  })
})

describe('comparePeriods', () => {
  const S = stateOf([
    wo(back(10), rows(3, 100, 5), { mins: 50 }), wo(back(8), rows(3, 100, 5), { mins: 70 }),
    wo(back(3), rows(4, 110, 5), { mins: 60 }),
  ])
  it('sessions, sets, volume and median length, with deltas', () => {
    const c = comparePeriods(S, rangeOf(TODAY, 7))
    expect(c.perWeek).toBe(false)
    expect(row(c, 'sessions')).toMatchObject({ cur: 1, prev: 2, delta: -1 })
    expect(row(c, 'sets')).toMatchObject({ cur: 4, prev: 6 })
    expect(row(c, 'volume')).toMatchObject({ cur: 2200, prev: 3000 })
    expect(row(c, 'volume').pct).toBeCloseTo(-800 / 3000)
    expect(row(c, 'length')).toMatchObject({ cur: 60, prev: 60 })
  })
  it('median key-lift e1RM change from lifts done in both periods', () => {
    const c = comparePeriods(S, rangeOf(TODAY, 7))
    expect(c.lifts.n).toBe(1)
    expect(c.lifts.medianPct).toBeGreaterThan(0.05)
  })
  it('muscles: sets per muscle in each period, busiest first', () => {
    const c = comparePeriods(S, rangeOf(TODAY, 7))
    expect(c.muscles.length).toBeGreaterThan(0)
    expect(c.muscles[0].cur).toBeGreaterThan(0)
    expect(c.muscles[0].prev).toBeGreaterThan(c.muscles[0].cur)
  })
  it('counts drops and assisted-without-body-weight like volume does', () => {
    const T = stateOf([wo(back(1), [{ w: 80, r: 8, done: true, type: 'dropset', drops: [{ w: 60, r: 8 }] }]), wo(back(2), rows(3, 40, 10), { id: ASSISTED })])
    expect(row(comparePeriods(T, rangeOf(TODAY, 7)), 'volume').cur).toBe(80 * 8 + 60 * 8)
  })
  it('empty and one-sided history: not enough, no NaN', () => {
    const e = comparePeriods(stateOf([]), rangeOf(TODAY, 28))
    expect(e.enough).toBe(false)
    expect(e.rows.every(r => r.pct == null || Number.isFinite(r.pct))).toBe(true)
    expect(row(e, 'length')).toMatchObject({ cur: null, prev: null, delta: null })
    expect(e.lifts).toMatchObject({ n: 0, medianPct: null })
    const o = comparePeriods(stateOf([wo(back(1))]), rangeOf(TODAY, 7))
    expect(o.enough).toBe(false)
    expect(row(o, 'sessions')).toMatchObject({ cur: 1, prev: 0, pct: null })
  })
  it('ignores a timer left running overnight', () => {
    const T = stateOf([wo(back(1), rows(1), { mins: 600 })])
    expect(row(comparePeriods(T, rangeOf(TODAY, 7)), 'length').cur).toBe(null)
  })
  it('ranges of different length compare per week', () => {
    const c = comparePeriods(S, rangeOf(TODAY, 7), rangeOf(back(7), 14))
    expect(c.perWeek).toBe(true)
    expect(row(c, 'sessions')).toMatchObject({ cur: 1, prev: 1 })
  })
})

describe('blocksOf', () => {
  it('splits at deload weeks, newest last, the running one clipped to today', () => {
    const S = stateOf([wo(back(40)), wo(back(33)), wo(back(12)), wo(back(2))])
    setDeloadEvery(S, 3, back(49))
    const b = blocksOf(S, TODAY)
    expect(b.length).toBeGreaterThanOrEqual(2)
    expect(b.at(-1).to).toBe(TODAY)
    expect(b[0].to < b[1].from).toBe(true)
  })
  it('none without sessions', () => { expect(blocksOf(stateOf([]), TODAY)).toEqual([]) })
})
