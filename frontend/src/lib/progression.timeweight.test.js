// Add time, then weight (upstream openGym #1621): double progression on the seconds of a hold.
import { describe, it, expect } from 'vitest'
import { nextPrescription, applyPrescription, POLICIES_FOR, timeRangeBottom } from './progression.ts'
import { EXDB, isAssisted } from './exercises.ts'

const LIFT = EXDB.find(e => !isAssisted(e)).id
const cfg = { id: LIFT, mode: 'time', sets: 2, sec: 40, weight: 10, prog: 'timeweight' }
// Each session: [goal seconds, weight, [held seconds per set]].
const hist = rows => ({
  unit: 'kg',
  workouts: rows.map(([goal, w, held], i) => ({
    d: '2026-02-0' + (i + 1),
    entries: [{ id: LIFT, target: { mode: 'time', sets: 2, sec: goal, weight: 10 }, sets: held.map(sec => ({ sec, w, done: true })) }],
  })),
})

describe('Add time, then weight', () => {
  it('is offered for timed exercises, and its range starts at three quarters of the time', () => {
    expect(POLICIES_FOR.time).toContain('timeweight')
    expect(timeRangeBottom(40)).toBe(30)
    expect(timeRangeBottom(60)).toBe(45)
    expect(timeRangeBottom(5)).toBe(5)
  })

  it('climbs the time at the same weight while it is under the top', () => {
    const p = nextPrescription(hist([[30, 10, [30, 32]]]), cfg)
    expect(p).toMatchObject({ kind: 'hold', weight: 10, sec: 35 })
    expect(nextPrescription(hist([[38, 10, [38, 38]]]), cfg).sec).toBe(40)
  })

  it('adds weight and goes back to the bottom once every set held the top', () => {
    const p = nextPrescription(hist([[40, 10, [40, 41]]]), cfg)
    expect(p.kind).toBe('up')
    expect(p.weight).toBeGreaterThan(10)
    expect(p.sec).toBe(30)
    const rows = applyPrescription([{ sec: 40, w: 10 }, { sec: 40, w: 10 }], p)
    expect(rows.map(r => [r.sec, r.w])).toEqual([[30, p.weight], [30, p.weight]])
  })

  it('repeats a short session, and takes the weight down after three', () => {
    expect(nextPrescription(hist([[35, 10, [35, 20]]]), cfg)).toMatchObject({ kind: 'hold', weight: 10, sec: 35 })
    const p = nextPrescription(hist([[35, 10, [35, 20]], [35, 10, [30, 20]], [35, 10, [25, 20]]]), cfg)
    expect(p.kind).toBe('deload')
    expect(p.weight).toBeLessThan(10)
    expect(p.sec).toBe(30)
  })

  it('keeps climbing time, as Add time does, on a hold with no weight logged', () => {
    const p = nextPrescription(hist([[40, 0, [40, 40]]]), { ...cfg, weight: 0 })
    expect(p).toMatchObject({ kind: 'up', sec: 45 })
    expect(p.weight).toBeUndefined()
  })
})
