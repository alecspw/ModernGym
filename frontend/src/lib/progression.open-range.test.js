import { describe, it, expect } from 'vitest'
import { nextPrescription, plannedOf, planChanged } from './progression.ts'
import { setsRepsOf, entryPlan } from './history.ts'

// #2125: a rep or hold range with no automatic progression. The range is the plan, nothing moves
// it, and the rows open at last time's numbers as the guide.
const lift = { id: '0025', sets: 3, reps: 8, repsMin: 5, weight: 60, prog: 'off' }
const hold = { id: '0464', mode: 'time', sets: 3, sec: 45, secMin: 30, prog: 'off' }
const done = (cfg, rows) => ({ unit: 'kg', workouts: [{ d: '2026-12-01', routineIds: ['r'], entries: [{ id: cfg.id, rid: 'r', target: { ...cfg }, planned: plannedOf(cfg), sets: rows }] }] })

describe('a range with no automatic progression', () => {
  it('is stamped as the plan, reps and seconds alike', () => {
    expect(plannedOf(lift)).toMatchObject({ sets: 3, reps: 8, repsMin: 5 })
    expect(plannedOf(hold)).toMatchObject({ sets: 3, sec: 45, secMin: 30 })
    // A bottom at or above the top is no range.
    expect(plannedOf({ ...hold, secMin: 45 }).secMin).toBeUndefined()
    expect(plannedOf({ ...lift, mode: 'reps', secMin: 30 }).secMin).toBeUndefined()
  })

  it('never moves the weight, reps or sets, even at the top of the range every set', () => {
    const S = done(lift, [8, 8, 8].map(r => ({ w: 60, r, done: true })))
    const p = nextPrescription(S, lift, { id: 'r' })
    expect(p).toEqual({ policy: 'off', kind: 'off' })
    const H = done(hold, [45, 45, 45].map(sec => ({ sec, w: 0, done: true })))
    expect(nextPrescription(H, hold, { id: 'r' })).toEqual({ policy: 'off', kind: 'off' })
  })

  it('a changed hold range is a changed plan, an unchanged one is not', () => {
    expect(planChanged(plannedOf(hold), hold)).toBe(false)
    expect(planChanged(plannedOf(hold), { ...hold, secMin: 35 })).toBe(true)
    // A session stamped before the field existed matches a plan without a range.
    expect(planChanged({ sets: 3, sec: 45 }, { ...hold, secMin: undefined })).toBe(false)
  })

  it('reads as the range on the plan line and the workout card', () => {
    expect(setsRepsOf(lift)).toContain('5–8')
    expect(setsRepsOf(hold)).toMatch(/0:30–0:45/)
    expect(entryPlan(plannedOf(hold), hold, 'time', 'kg').text).toMatch(/3 × 0:30–0:45/)
    expect(entryPlan(plannedOf(lift), lift, 'reps', 'kg').text).toMatch(/3 × 5–8/)
  })
})
