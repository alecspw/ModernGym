import { describe, expect, it } from 'vitest'
import { buildCompletedWorkout } from './finish-workout.ts'
import { cascadeWeight } from './history.ts'
import { makeSideSet } from './workout-model.ts'

describe('finishing drops live-session marks', () => {
  it('strips a running Flow set timer (t0) and keeps a finished one (dur)', () => {
    const active = {
      id: 'a', d: '2026-12-20', start: 1000,
      entries: [{ id: 'squat', sets: [
        { done: true, r: 5, w: 100, dur: 42 },
        { done: false, r: 5, w: 100, t0: 1500 },
        { done: true, r: 5, w: 100, dur: 38, t0: 1600 },
      ] }],
    }
    const sets = buildCompletedWorkout(active, { end: 2000 }).entries[0].sets
    expect(JSON.stringify(sets)).not.toContain('t0')
    expect(sets.map(s => s.dur)).toEqual([42, undefined, 38])
  })

  it('strips the weight cascade follower marks (#2156), on rows and on sides', () => {
    let sets = [{ w: 75, r: 5 }, { w: 75, r: 5 }]
    sets[0] = { ...sets[0], w: 80 }
    sets = cascadeWeight(sets, 0, 80, undefined, 0, { prev: 75 })
    expect(sets[0].wLead).toBeDefined()
    expect(sets[1].wFollow).toBe(sets[0].wLead)
    let side = [makeSideSet({ w: 20, r: 8 }), makeSideSet({ w: 20, r: 8 })]
    side = cascadeWeight(side, 0, 22, 'L', 0, { prev: 20 })
    const tick = rows => rows.map(r => ({ ...r, done: true, ...(r.sides ? { sides: { L: { ...r.sides.L, done: true }, R: { ...r.sides.R, done: true } } } : {}) }))
    const active = { id: 'a', d: '2026-12-20', start: 1000, entries: [{ id: 'squat', sets: tick(sets) }, { id: 'lunge', sets: tick(side) }] }
    const done = buildCompletedWorkout(active, { end: 2000 })
    const json = JSON.stringify(done.entries)
    expect(json).not.toContain('wLead')
    expect(json).not.toContain('wFollow')
    expect(done.entries[0].sets.map(s => s.w)).toEqual([80, 80])
  })
})
