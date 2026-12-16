/* api/coach/core/signals.js re-implements run records, hold bests, rep-range mix and the run-name
 * rule over raw state (the api image has no frontend/). Pinned here against the real modules. */
import { describe, it, expect } from 'vitest'
import { runsOf, holdsOf, repMixOf, isRunName } from '../../../api/coach/core/signals.js'
import { runRecords } from './run-records.ts'
import { holdBest } from './hold-records.ts'
import { repZones } from './rep-zones.ts'
import { kindOfName } from './cardio-goals.js'

const NOW = Date.parse('2026-11-08T12:00:00Z')
const day = n => new Date(NOW - n * 86400000).toISOString().slice(0, 10)
const row = (min, speed, at) => ({ min, speed, at, done: true, phase: 'work', mode: 'cardio' })

describe('coach signals match the app', () => {
  it('run-name rule', () => {
    for (const n of ['Treadmill', 'Running', 'Elliptical machine walk', 'Incline walk', 'High knee run in place', 'Stationary bike', 'Laufband', 'Burpee'])
      expect(isRunName(n), n).toBe(kindOfName(n) === 'run')
  })
  it('run records over rows', () => {
    const S = { workouts: [
      { id: 'a', d: day(9), entries: [{ id: '2197', sets: [row(5, 10, 1), row(5, 12, 2), row(10, 9, 3)] }] },
      { id: 'b', d: day(2), entries: [{ id: '2197', sets: [row(30, 11, 1)] }] }
    ] }
    const S2 = S
    const app = runRecords({ ...S2, workouts: S.workouts }, undefined, 'km')
    const mine = runsOf(S2, NOW).records
    expect(mine.k1.v).toBeCloseTo(app.k1.v, 1)
    expect(mine.k5.v).toBeCloseTo(app.k5.v, 1)
    expect(mine.longestKm.v).toBeCloseTo(app.longest.v, 2)
    expect(mine.paceSecPerKm.v).toBeCloseTo(app.pace.v, 1)
  })
  it('hold best and rep mix', () => {
    const W = [{ d: day(3), entries: [{ id: '0001', sets: [{ sec: 40, done: true, mode: 'time' }, { sec: 55, w: 5, done: true, mode: 'time' }, ...Array.from({ length: 8 }, () => ({ w: 20, r: 3, done: true })), ...Array.from({ length: 8 }, () => ({ w: 20, r: 15, done: true })), ...Array.from({ length: 4 }, () => ({ w: 20, r: 8, done: true }))] }] }]
    const best = holdBest({ workouts: W }, '0001')
    expect(holdsOf({ workouts: W })[0]).toMatchObject({ sec: best.sec, w: best.w })
    const z = repZones(W), m = repMixOf({ workouts: W }, NOW)
    expect(m.strengthPct).toBe(Math.round(z.sets.strength / z.total * 100))
    expect(m.endurancePct).toBe(Math.round(z.sets.endurance / z.total * 100))
  })
})
