import { describe, expect, test } from 'vitest'
import { overAndTired } from './fatigue-warning.js'

const BENCH = '0025'
const TODAY = '2026-10-28'
const NOW = new Date(TODAY + 'T12:00:00').getTime()
const wk = (d, n) => ({ id: d, d, start: new Date(d + 'T10:00:00').getTime(), entries: [{ id: BENCH, sets: Array.from({ length: n }, () => ({ w: 60, r: 8, done: true })) }] })
const run = S => overAndTired({ weekStart: 1, unit: 'kg', bodyweight: [], ...S }, [BENCH], { now: NOW, today: TODAY })

describe('overAndTired', () => {
  test('over target and still tired is flagged', () => {
    const r = run({ workouts: [wk('2026-10-26', 12), wk('2026-10-27', 12)] })
    expect(r.find(x => x.slug === 'chest')).toMatchObject({ slug: 'chest', hi: 20 })
  })
  test('over target but rested is not', () => {
    expect(run({ workouts: [wk('2026-10-26', 24)].map(w => ({ ...w, d: '2026-10-26', start: NOW - 20 * 86400000 })) })).toEqual([])
  })
  test('under target and tired is not', () => {
    expect(run({ workouts: [wk('2026-10-27', 4)] })).toEqual([])
  })
  test('empty session or history', () => {
    expect(overAndTired({ workouts: [], bodyweight: [] }, [], { now: NOW, today: TODAY })).toEqual([])
    expect(run({ workouts: [] })).toEqual([])
  })
})
