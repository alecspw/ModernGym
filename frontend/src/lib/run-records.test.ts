import { describe, expect, it } from 'vitest'
import { splitsOf, bestEffort, runRecords, runPrs, goalStreak } from './run-records.ts'
import { cardioWeekTotals } from './cardio-goals.js'

// 12 km/h = 5:00 /km
const row = (min: number, speed: number, extra = {}) => ({ min, speed, ...extra })
const S0 = { customEx: [{ id: 'run', n: 'Running' }, { id: 'bike', n: 'Cycling' }] }
const run = (id: string, d: string, rows: any[], ex = 'run') => ({ id, d, entries: [{ id: ex, target: { mode: 'cardio' }, sets: rows.map(r => ({ done: true, ...r })) }] })

describe('splitsOf', () => {
  it('gives seconds per whole km across speed changes', () => {
    // 5 min at 12 km/h = 1 km (300 s); then 5 min at 6 km/h = 0.5 km; then 5 min at 12 = 1 km
    expect(splitsOf([row(5, 12), row(5, 6), row(5, 12)])).toEqual([300, 450])
  })
  it('orders by at', () => {
    expect(splitsOf([row(5, 6, { at: 2 }), row(5, 12, { at: 1 })])).toEqual([300])
    expect(splitsOf([row(5, 12, { at: 1 }), row(5, 6, { at: 2 })])).toEqual([300])
  })
  it('reads km-only rows with a time, skips rows without time or distance, takes zero rows', () => {
    expect(splitsOf([{ min: 10, km: 2 }])).toEqual([300, 300])
    expect(splitsOf([{ km: 3 }, { min: 5 }, row(0, 12), { min: 6, speed: 0 }])).toEqual([])
    expect(splitsOf([])).toEqual([])
    expect(splitsOf(null as any)).toEqual([])
  })
  it('splits by a mile', () => {
    expect(splitsOf([row(10, 9.656064)], 1.609344)).toEqual([600])
  })
})

describe('bestEffort', () => {
  it('finds the fastest stretch, not just the start', () => {
    const rows = [row(10, 6), row(5, 12)] // km 0-1 at 10:00, then 1 km in 5:00
    expect(bestEffort(rows, 1)).toBe(300)
    expect(bestEffort([row(5, 12), row(10, 6)], 1)).toBe(300)
  })
  it('is null when the run is too short or empty', () => {
    expect(bestEffort([row(10, 6)], 5)).toBeNull()
    expect(bestEffort([], 1)).toBeNull()
    expect(bestEffort([row(5, 12)], 0)).toBeNull()
  })
  it('handles a window starting inside a stretch', () => {
    // 0.5 km at 6 min/km (3 min), then 1.5 km at 4 min/km (6 min): best 1 km is all in the fast part
    const rows = [row(3, 10), row(6, 15)]
    expect(bestEffort(rows, 1)).toBe(240)
  })
})

describe('runRecords / runPrs', () => {
  const H = { ...S0, workouts: [
    run('a', '2026-01-01', [row(30, 10)]),                       // 5 km, 6:00/km
    run('b', '2026-01-08', [row(25, 12)]),                       // 5 km, 5:00/km
    run('c', '2026-01-09', [row(60, 20)], 'bike'),               // a ride: ignored
    { id: 'x', d: '2026-01-10', entries: [{ id: 'run', sets: [{ min: 10, speed: 12 }] }] }, // not done
  ] }
  it('takes the fastest 1k/5k, longest and pace over runs only', () => {
    const r = runRecords(H)
    expect(r.k1).toMatchObject({ v: 300, wid: 'b' })
    expect(r.k5).toMatchObject({ v: 1500, wid: 'b' })
    expect(r.k10).toBeNull()
    expect(r.longest).toMatchObject({ v: 5 })
    expect(r.pace).toMatchObject({ v: 300, d: '2026-01-08' })
  })
  it('is empty without runs', () => {
    expect(runRecords({ ...S0, workouts: [] })).toEqual({ k1: null, k5: null, k10: null, longest: null, pace: null })
    expect(runRecords(null)).toEqual({ k1: null, k5: null, k10: null, longest: null, pace: null })
  })
  it('lists what a workout beats, the first run being none', () => {
    const w = run('n', '2026-02-01', [row(55, 12)]) // 11 km at 5:00
    const kinds = runPrs(H, w).map(p => p.kind)
    expect(kinds).toEqual(['longest']) // a first 10k beats no 10k
    expect(runPrs(H, w)[0]).toEqual({ kind: 'longest', v: 11, prev: 5 })
    expect(runPrs({ ...S0, workouts: [] }, w)).toEqual([])
    expect(runPrs({ ...H, workouts: [...H.workouts, w] }, w).map(p => p.kind)).toEqual(['longest'])
    expect(runPrs(H, run('f', '2026-02-02', [row(5, 13.333333)])).map(p => p.kind)).toEqual(['k1', 'pace'])
  })
  it('counts a mile as the shortest effort in a miles profile', () => {
    // 5 km at 5:00 /km: a mile takes 8:02.3 (1.609344 km), and nothing shorter is a record
    const r = runRecords(H, undefined, 'mi')
    expect(r.k1?.v).toBeCloseTo(300 * 1.609344, 1)
    expect(r.k5).toMatchObject({ v: 1500 })
    expect(runRecords(H, undefined, 'km').k1?.v).toBe(300)
    // a run that is quicker over a mile but not over a km (10 min at 12 km/h is 2 km: fine) beats the mile record
    const faster = run('m', '2026-02-03', [row(8, 12.1)])
    expect(runPrs(H, faster, 'mi').map(p => p.kind)).toContain('k1')
    expect(runPrs(H, faster, 'mi')[0]!.v).toBeCloseTo(1.609344 / 12.1 * 3600, 1)
  })
  it('a slower run beats nothing', () => {
    expect(runPrs(H, run('n', '2026-02-01', [row(20, 9)]))).toEqual([])
  })
})

describe('goalStreak', () => {
  const wk = (m: number) => ({ week: 'x', by: { any: { min: m, km: 0, n: 1 } } })
  const goal = { kind: 'any', unit: 'min', v: 150 }
  it('counts back from the latest finished week; the running one adds only when met', () => {
    expect(goalStreak([wk(10), wk(150), wk(200), wk(0)], goal)).toBe(2)
    expect(goalStreak([wk(10), wk(150), wk(200), wk(160)], goal)).toBe(3)
    expect(goalStreak([wk(200), wk(10), wk(200)], goal)).toBe(1)
  })
  it('is 0 for no weeks or goal', () => {
    expect(goalStreak([], goal)).toBe(0)
    expect(goalStreak([wk(500)], null)).toBe(0)
    expect(goalStreak(null as any, goal)).toBe(0)
  })
  it('reads cardioWeekTotals', () => {
    const S = { ...S0, workouts: [run('a', '2026-06-01', [row(60, 10)]), run('b', '2026-06-08', [row(60, 10)])] }
    const weeks = cardioWeekTotals(S, { weeks: 4, today: '2026-06-10' })
    expect(goalStreak(weeks, { kind: 'run', unit: 'min', v: 30 })).toBe(2)
  })
})
