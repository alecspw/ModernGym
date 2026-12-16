import { describe, expect, it } from 'vitest'
import { explainPlan } from './progression-explain.js'

const sets = (...r) => r.map(x => ({ w: 60, r: x, done: true }))
const up = { policy: 'linear', kind: 'up', weight: 62.5, why: ['Every rep last time. {0} {1} more.', 2.5, 'kg'] }

describe('explainPlan', () => {
  it('linear: every set hit, raises on a clean session', () => {
    const e = explainPlan(up, { id: 'bench', reps: 5, inc: 2.5 }, { target: { reps: 5 }, sets: sets(5, 5, 5) }, 'kg')
    expect(e.why).toBe(up.why)
    expect(e.last.map(s => s.hit)).toEqual([true, true, true])
    expect(e.rule).toEqual({ label: 'Linear progression', inc: 2.5, range: null })
    expect(e.ifHit).toEqual(['Add {0} {1}', 2.5, 'kg'])
    expect(e.ifMiss).toEqual(['Same weight again. Deload after {0} missed sessions in a row.', 3])
  })
  it('double progression: range, hold below the top, raise at the top', () => {
    const cfg = { id: 'curl', reps: 12, repsMin: 8, inc: 2 }
    const hold = { policy: 'double', kind: 'hold', weight: 20, reps: 10, why: ['Same weight, aim for {0} reps this time.', 10] }
    const a = explainPlan(hold, cfg, { target: { reps: 12 }, sets: sets(9, 9, 9) }, 'kg')
    expect(a.rule.range).toEqual([8, 12])
    expect(a.ifHit).toEqual(['Same weight, aim for {0} reps this time.', 11])
    const b = explainPlan({ ...hold, reps: 12 }, cfg, null, 'kg')
    expect(b.last).toEqual([])
    expect(b.ifHit).toEqual(['Add {0} {1}, back to {2} reps', 2, 'kg', 8])
  })
  it('a missed session marks the short sets', () => {
    const hold = { policy: 'linear', kind: 'hold', weight: 60, why: ['Not every set reached {0} yet. Same weight and target again ({1} of {2} to go).', 5, 2, 3] }
    const e = explainPlan(hold, { id: 'bench', reps: 5 }, { target: { reps: 5 }, sets: [...sets(5, 4), { w: 20, r: 10, warmup: true, done: true }] }, 'kg')
    expect(e.last).toEqual([{ w: 60, r: 5, hit: true }, { w: 60, r: 4, hit: false }])
  })
  it('a deload says where it climbs from', () => {
    const d = { policy: 'linear', kind: 'deload', weight: 54, why: ['Stuck for {0} sessions. Deload to {1} {2}.', 3, 54, 'kg'] }
    const e = explainPlan(d, { id: 'bench', reps: 5, inc: 2.5 }, { sets: sets(4, 4, 3) }, 'kg')
    expect(e.ifHit).toEqual(['Then add {0} {1} again', 2.5, 'kg'])
    expect(e.ifMiss).toEqual(['Stay at {0} {1} and try again', 54, 'kg'])
  })
  it('has nothing to say without a plan, and no next steps for the other rules', () => {
    expect(explainPlan({ kind: 'off', policy: 'off' }, {}, null)).toBeNull()
    const e = explainPlan({ policy: 'density', kind: 'hold', weight: 60, why: ['Missed reps last time. Same weight and rest again ({0} of {1} to go).', 2, 3] }, { reps: 8 }, null)
    expect(e.ifHit).toBeNull()
    expect(e.ifMiss).toBeNull()
  })
})
