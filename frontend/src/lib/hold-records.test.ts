import { describe, expect, it } from 'vitest'
import { holdPrs, holdBest } from './hold-records.ts'

const hold = (sets: any[], id = 'h1') => ({ id, target: { mode: 'time' }, sets })
const wk = (id: string, ...entries: any[]) => ({ id, d: '2026-01-01', entries })
const t = (sec: number, w = 0, extra = {}) => ({ sec, w, done: true, ...extra })

describe('holdBest', () => {
  it('is the longest hold, the heavier on a tie, null without one', () => {
    const H = { workouts: [wk('a', hold([t(30), t(45, 5), t(45, 10)])), wk('b', hold([t(20)]))] }
    expect(holdBest(H, 'h1')).toEqual({ sec: 45, w: 10 })
    expect(holdBest(H, 'nope')).toBeNull()
    expect(holdBest({ workouts: [] }, 'h1')).toBeNull()
    expect(holdBest(null, 'h1')).toBeNull()
  })
  it('ignores undone, warm-up and zero rows, counts both sides', () => {
    const H = { workouts: [wk('a', hold([t(90, 0, { done: false }), t(0), { sides: { L: t(40), R: t(50) } }]))] }
    expect(holdBest(H, 'h1')?.sec).toBe(50)
  })
})

describe('holdPrs', () => {
  const H = { workouts: [wk('a', hold([t(30), t(40, 10)]))] }
  it('beats the longest hold at the same weight or heavier', () => {
    expect(holdPrs(H, [hold([t(35)])])).toEqual([{ exId: 'h1', sec: 35, w: 0, prev: 30 }])
    expect(holdPrs(H, [hold([t(30)])])).toEqual([])
    expect(holdPrs(H, [hold([t(25)])])).toEqual([])
  })
  it('a longer hold with the weight earns it, a lighter one has to beat the heavier set', () => {
    expect(holdPrs(H, [hold([t(41, 10)])])).toEqual([{ exId: 'h1', sec: 41, w: 10, prev: 40 }])
    expect(holdPrs(H, [hold([t(41, 15)])])).toEqual([]) // never held that heavy: a weight record, not a hold one
    expect(holdPrs(H, [hold([t(39, 5)])])).toEqual([])  // the 40 s at 10 kg stands
  })
  it('bodyweight holds compare with bodyweight holds only', () => {
    expect(holdPrs(H, [hold([t(31)])])).toEqual([{ exId: 'h1', sec: 31, w: 0, prev: 30 }])
    expect(holdPrs(H, [hold([t(35)])])[0]?.prev).toBe(30)
    expect(holdPrs(H, [hold([t(100, 20)])])).toEqual([])
  })
  it('a first hold of an exercise is no record', () => {
    expect(holdPrs({ workouts: [] }, [hold([t(60)])])).toEqual([])
    expect(holdPrs(H, [hold([t(60)], 'other')])).toEqual([])
  })
  it('keeps one, the best, per exercise; leaves the workout itself out with skipId', () => {
    expect(holdPrs(H, [hold([t(32), t(36)])])).toEqual([{ exId: 'h1', sec: 36, w: 0, prev: 30 }])
    const H2 = { workouts: [...H.workouts, wk('me', hold([t(50)]))] }
    expect(holdPrs(H2, [hold([t(50)])])).toEqual([])
    expect(holdPrs(H2, [hold([t(50)])], { skipId: 'me' })).toEqual([{ exId: 'h1', sec: 50, w: 0, prev: 30 }])
  })
  it('survives junk', () => {
    expect(holdPrs(null, null as any)).toEqual([])
    expect(holdPrs(H, [null, {}, hold([])])).toEqual([])
  })
})
