import { describe, expect, it } from 'vitest'
import { lastDoneOf, totalWorkSets, previewMinutes, workSetsOf } from './routine-preview.js'

describe('routine preview numbers', () => {
  it('finds the newest workout with one of the routines, by routineIds or the old routineId', () => {
    const S = { workouts: [{ d: '2026-01-02', routineIds: ['a'] }, { d: '2026-01-09', routineId: 'b' }, { d: '2026-02-01', routineIds: ['c'] }] }
    expect(lastDoneOf(S, ['a', 'b'])).toBe('2026-01-09')
    expect(lastDoneOf(S, 'a')).toBe('2026-01-02')
    expect(lastDoneOf(S, ['zzz'])).toBeNull()
    expect(lastDoneOf({}, ['a'])).toBeNull()
  })
  it('counts work sets only, warm-ups left out', () => {
    const e = { id: '0025', target: { sets: 3 }, sets: [{ phase: 'warmup' }, {}, {}, {}] }
    expect(workSetsOf(e)).toBe(3)
    expect(totalWorkSets([e, { id: '0027', target: {}, sets: [{}, {}] }])).toBe(5)
  })
  it('estimates minutes from the work sets, 0 for no entries', () => {
    expect(previewMinutes([])).toBe(0)
    const e = n => ({ id: 'x', target: { reps: 8 }, sets: Array.from({ length: n }, () => ({})) })
    expect(previewMinutes([e(4), e(4)])).toBeGreaterThan(previewMinutes([e(2), e(2)]))
  })
})
