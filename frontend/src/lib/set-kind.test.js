import { describe, it, expect } from 'vitest'
import { setKindOf, applySetKind } from './set-kind.js'
import { isFailureSet, isDropSet, isClusterSet, isRestPauseSet, dropsOf, clustersOf } from './workout-model.ts'

const row = { w: 60, r: 9, done: false }

describe('set kinds', () => {
  it('reads every kind off the row fields', () => {
    expect(setKindOf(row)).toBe('normal')
    expect(setKindOf({ ...row, phase: 'warmup' })).toBe('warmup')
    expect(setKindOf({ ...row, failure: true })).toBe('failure')
    expect(setKindOf({ ...row, type: 'dropset', drops: [{ w: 50, r: 6 }] })).toBe('dropset')
    expect(setKindOf({ ...row, type: 'restpause', clusters: [{ r: 3, restSec: 15 }] })).toBe('restpause')
    expect(setKindOf({ ...row, type: 'restpause', cluster: true, clusters: [{ r: 3, restSec: 15 }] })).toBe('cluster')
  })
  it('applies each kind and reads it back', () => {
    expect(setKindOf(applySetKind(row, 'warmup'))).toBe('warmup')
    expect(isFailureSet(applySetKind(row, 'failure'))).toBe(true)
    const d = applySetKind(row, 'dropset')
    expect(isDropSet(d)).toBe(true)
    expect(dropsOf(d)).toHaveLength(1)
    expect(dropsOf(d)[0].w).toBeLessThan(60)
    const rp = applySetKind(row, 'restpause')
    expect(isRestPauseSet(rp) && !isClusterSet(rp)).toBe(true)
    expect(clustersOf(rp).reduce((n, c) => n + c.r, 0)).toBe(9)
    const c = applySetKind(row, 'cluster')
    expect(isClusterSet(c)).toBe(true)
    expect(clustersOf(c).map(x => x.r)).toEqual([3, 3, 3])
    expect(c.r).toBe(9)
  })
  it('never makes a warm-up a failure set or a shape, and drops them when a row becomes one', () => {
    const w = { ...row, phase: 'warmup' }
    expect(applySetKind(w, 'failure')).toBe(w)
    expect(applySetKind(w, 'dropset')).toBe(w)
    const hard = applySetKind({ ...row, failure: true, type: 'dropset', drops: [{ w: 50, r: 5 }] }, 'warmup')
    expect(isFailureSet(hard)).toBe(false)
    expect(hard.drops).toBeUndefined()
    expect(hard.failure).toBeUndefined()
  })
  it('normal clears the failure mark, the drops and the clusters', () => {
    for (const k of ['failure', 'dropset', 'restpause', 'cluster']) {
      const n = applySetKind(applySetKind(row, k), 'normal')
      expect(setKindOf(n)).toBe('normal')
      expect(n.drops).toBeUndefined()
      expect(n.clusters).toBeUndefined()
      expect(n.cluster).toBeUndefined()
      expect(n.failure).toBeUndefined()
      expect(n.r).toBe(9)
    }
    expect(applySetKind({ ...row, phase: 'warmup' }, 'normal').phase).toBe('work')
  })
  it('a drop keeps the failure mark', () => {
    expect(isFailureSet(applySetKind({ ...row, failure: true }, 'dropset'))).toBe(true)
  })
})
