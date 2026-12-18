import { describe, expect, it, vi } from 'vitest'
vi.mock('./plateau.js', () => ({ activePlateaus: S => S.plateaus || [] }))
import { workoutInsight } from './workout-insight.js'

const sets = (w, n) => Array.from({ length: n }, () => ({ w, r: 10, done: true }))
const wo = (id, start, kg, extra = {}) => ({ id, start, end: start + 3600e3, routineIds: ['legs'], entries: [{ id: 'squat', sets: sets(kg, 3) }], ...extra })

describe('workoutInsight', () => {
  it('compares volume with the last session of the same routine', () => {
    const S = { unit: 'kg', workouts: [wo('a', 1, 100), wo('x', 2, 50, { routineIds: ['push'] }), wo('b', 3, 110)] }
    expect(workoutInsight(S, S.workouts[2]).vol).toEqual({ pct: 10 })
    expect(workoutInsight(S, wo('c', 4, 112)).vol).toEqual({ pct: 0 })
    expect(workoutInsight(S, wo('d', 4, 101)).vol).toEqual({ pct: -8 })
  })
  it('leaves out an exercise skipped today', () => {
    const prev = wo('a', 1, 100, { entries: [{ id: 'squat', sets: sets(100, 3) }, { id: 'lunge', sets: sets(40, 3) }] })
    const S = { workouts: [prev] }
    expect(workoutInsight(S, wo('b', 2, 105)).vol).toEqual({ pct: 5 })
  })
  it('says nothing about volume for a session cut short', () => {
    const S = { workouts: [wo('a', 1, 100, { entries: [{ id: 'squat', sets: sets(100, 4) }] })] }
    expect(workoutInsight(S, wo('b', 2, 100, { entries: [{ id: 'squat', sets: sets(100, 2) }] })).vol).toBeNull()
  })
  it('says when it is the first time, and has nothing without a routine', () => {
    const S = { workouts: [wo('a', 1, 100)] }
    expect(workoutInsight(S, S.workouts[0])).toEqual({ vol: null, first: true, stalled: null })
    expect(workoutInsight(S, wo('f', 5, 100, { routineIds: [] })).first).toBe(false)
  })
  it('names a lift of this workout that has stalled', () => {
    const S = { workouts: [wo('a', 1, 100)], plateaus: [{ exId: 'bench' }, { exId: 'squat' }] }
    expect(workoutInsight(S, S.workouts[0]).stalled).toBe('squat')
  })
})
