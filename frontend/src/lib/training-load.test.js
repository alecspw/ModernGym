import { describe, expect, it } from 'vitest'
import { setCounts, acwrOf, weeklyLoad, trainingLoad, statusOfRatio, exerciseVolumeSeries } from './training-load.ts'
import { setDeloadEvery } from './deload-cycle.js'
import { TODAY, BENCH, ASSISTED, wo, rows, steady, stateOf, back } from './analytics-e.fixtures.js'

describe('setCounts', () => {
  it('counts ticked work sets; warm-ups, cardio and unticked rows are out', () => {
    const w = wo(TODAY, [], { entries: [
      { id: BENCH, sets: [{ w: 40, r: 10, done: true, phase: 'warmup' }, ...rows(2), { w: 100, r: 5, done: false }] },
      { id: '9999', sets: [{ mode: 'cardio', min: 20, done: true }] },
    ] })
    expect(setCounts(w)).toEqual({ work: 2, hard: 2 })
  })
  it('hard is RIR <= 3 or unrated; a per-side row is two sets; a drop-set row is one', () => {
    const w = wo(TODAY, [
      { w: 100, r: 5, done: true, rir: 4 },
      { w: 100, r: 5, done: true, rir: 3 },
      { w: 100, r: 5, done: true },
      { w: 20, r: 10, done: true, rpe: 6 },
      { sides: { L: { w: 20, r: 8, done: true, rir: 1 }, R: { w: 20, r: 8, done: false } } },
      { w: 80, r: 8, done: true, type: 'dropset', drops: [{ w: 60, r: 8 }, { w: 40, r: 8 }], rir: 1 },
    ])
    expect(setCounts(w)).toEqual({ work: 6, hard: 4 })
  })
  it('empty or malformed input is zero', () => {
    expect(setCounts(null)).toEqual({ work: 0, hard: 0 })
    expect(setCounts({ entries: [{ id: 'x', sets: [null, 3] }] })).toEqual({ work: 0, hard: 0 })
  })
})

describe('weeklyLoad', () => {
  it('twelve weeks, oldest first, the running week partial and last; sums volume and hard sets', () => {
    const S = stateOf([wo(TODAY, rows(3, 100, 5)), wo(back(7), rows(2, 50, 10, { rir: 5 }))])
    const w = weeklyLoad(S, TODAY)
    expect(w).toHaveLength(12)
    expect(w[11]).toMatchObject({ wk: '2026-12-14', current: true, sessions: 1, volume: 1500, hard: 3, work: 3 })
    expect(w[10]).toMatchObject({ wk: '2026-12-07', sessions: 1, volume: 1000, hard: 0, work: 2 })
    expect(w[0].wk).toBe('2026-09-28')
  })
  it('counts drops and per-side rows through sessionVolume', () => {
    const S = stateOf([wo(TODAY, [
      { w: 80, r: 8, done: true, type: 'dropset', drops: [{ w: 60, r: 8 }, { w: 45, r: 6 }] },
      { sides: { L: { w: 14, r: 10, done: true }, R: { w: 12.5, r: 6, done: true } } },
    ])])
    expect(weeklyLoad(S, TODAY)[11].volume).toBe(80 * 8 + 60 * 8 + 45 * 6 + 140 + 75)
  })
  it('an assistance machine with body weight off adds no volume', () => {
    const S = stateOf([wo(TODAY, rows(3, 40, 10), { id: ASSISTED })])
    const w = weeklyLoad(S, TODAY)[11]
    expect(w.volume).toBe(0)
    expect(w.work).toBe(3)
  })
  it('marks deload weeks and ignores workouts after today', () => {
    const S = stateOf([wo(TODAY), wo('2026-12-30')])
    setDeloadEvery(S, 4, back(21))
    const w = weeklyLoad(S, TODAY)
    expect(w.filter(x => x.deload).map(x => x.wk)).toEqual(['2026-12-14'])
    expect(w[11].sessions).toBe(1)
  })
  it('empty history gives twelve empty weeks', () => {
    expect(weeklyLoad(stateOf([]), TODAY).every(x => x.sessions === 0 && x.volume === 0)).toBe(true)
  })
})

describe('acwrOf', () => {
  it('hidden below four weeks of data, with the reason', () => {
    expect(acwrOf(stateOf(steady(20)), TODAY)).toMatchObject({ ratio: null, reason: 'short' })
    expect(acwrOf(stateOf([]), TODAY).reason).toBe('short')
  })
  it('hidden when nothing was trained in the last 28 days, or only on two days', () => {
    expect(acwrOf(stateOf([wo(back(90)), wo(back(60))]), TODAY).reason).toBe('stale')
    expect(acwrOf(stateOf([wo(back(90)), wo(back(5)), wo(back(2))]), TODAY).reason).toBe('sparse')
  })
  it('steady training reads 1 and steady', () => {
    const a = acwrOf(stateOf(steady(60)), TODAY)
    expect(a.ratio).toBeGreaterThan(0.9)
    expect(a.ratio).toBeLessThan(1.15)
    expect(a.status).toBe('steady')
    expect(a.basis).toBe('volume')
  })
  it('a week of double load after a steady month is a big jump, a quiet week eases off', () => {
    const base = steady(40, 2).filter(w => w.d < back(7))
    const jump = [...base, ...[6, 5, 4, 3, 2, 1, 0].map(i => wo(back(i), rows(8, 100, 8)))]
    expect(acwrOf(stateOf(jump), TODAY).status).toBe('jump')
    const quiet = steady(40, 2).filter(w => w.d < back(7)).concat(wo(back(1), rows(1, 50, 5)))
    expect(acwrOf(stateOf(quiet), TODAY).status).toBe('easing')
  })
  it('a profile with no tonnage (assisted, body weight off) falls back to sets', () => {
    const S = stateOf(steady(60, 2, () => rows(3, 40, 10)).map(w => ({ ...w, entries: [{ id: ASSISTED, sets: w.entries[0].sets }] })))
    const a = acwrOf(S, TODAY)
    expect(a.basis).toBe('sets')
    expect(a.status).toBe('steady')
  })
  it('thresholds', () => {
    expect([0.79, 0.8, 1.3, 1.31, 1.5, 1.51].map(statusOfRatio)).toEqual(['easing', 'steady', 'steady', 'rising', 'rising', 'jump'])
  })
})

describe('exerciseVolumeSeries', () => {
  it('is the tonnage of that exercise per session, others cut out, zero sessions dropped', () => {
    const S = stateOf([
      wo(back(2), [], { entries: [{ id: BENCH, sets: rows(3, 100, 5) }, { id: '0001', sets: rows(5, 50, 10) }] }),
      wo(back(1), rows(3, 40, 10), { id: ASSISTED }),
      wo(TODAY, rows(2, 100, 5)),
    ])
    expect(exerciseVolumeSeries(S, BENCH).map(p => p.y)).toEqual([1500, 1000])
    expect(exerciseVolumeSeries(S, ASSISTED)).toEqual([])
  })
})

// Timing budgets hold exactly on CI; a busy dev machine (Windows, a parallel run) gets PERF_SLACK times them (default 3).
const SLACK = process.env.CI ? 1 : Number(process.env.PERF_SLACK) || 3

describe('performance', () => {
  it('1,200 workouts: weekly load and ratio under 50 ms', () => {
    const S = stateOf(Array.from({ length: 1200 }, (_, i) => wo(back(Math.floor(i / 1.6)), rows(5, 60 + (i % 30), 8, { rir: i % 5 }))).reverse())
    trainingLoad(S, TODAY) // warm the volume cache the way a second render sees it
    const t0 = performance.now()
    const r = trainingLoad(S, TODAY)
    const ms = performance.now() - t0
    expect(r.weeks).toHaveLength(12)
    expect(r.acwr.ratio).not.toBeNull()
    expect(ms).toBeLessThan(50 * SLACK)
  })
  it('and cold, still within budget', () => {
    const S = stateOf(Array.from({ length: 1200 }, (_, i) => wo(back(Math.floor(i / 1.6)), rows(5, 60, 8))).reverse())
    const t0 = performance.now()
    trainingLoad(S, TODAY)
    expect(performance.now() - t0).toBeLessThan(150 * SLACK)
  })
})
