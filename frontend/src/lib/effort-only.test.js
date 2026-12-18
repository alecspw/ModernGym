// Sets and effort only (upstream openGym #1922): an exercise logged without reps.
import { describe, it, expect } from 'vitest'
import { isEffortOnly, effortKindFor, effortOf, setLabel } from './history.ts'

describe('sets and effort only', () => {
  it('is a reps exercise switched to it, nothing else', () => {
    expect(isEffortOnly({ effortOnly: true })).toBe(true)
    expect(isEffortOnly({ effortOnly: true, mode: 'reps' })).toBe(true)
    expect(isEffortOnly({ effortOnly: true, mode: 'time' })).toBe(false)
    expect(isEffortOnly({})).toBe(false)
  })

  it('always rates sets: the profile scale, else RIR, even with Effort off', () => {
    const off = { modules: { effort: false } }
    expect(effortOf(off)).toBe('none')
    expect(effortKindFor(off, { effortOnly: true })).toBe('rir')
    expect(effortKindFor({ effort: 'rpe' }, { effortOnly: true })).toBe('rpe')
    expect(effortKindFor({ effort: 'none' }, { effortOnly: true })).toBe('rir')
    expect(effortKindFor({ effort: 'rpe' }, {})).toBe('rpe')
  })

  it('reads a set as its load, without reps', () => {
    const cfg = { id: 'x1', effortOnly: true, mode: 'reps' }
    expect(setLabel('x1', { w: 60, r: 10, rir: 2, done: true }, cfg)).toBe('60')
    expect(setLabel('x1', { w: 60, r: 10, done: true }, { id: 'x1' })).toBe('60×10')
  })
})

describe('progression on an effort-only exercise', () => {
  it('stays off: no counted reps to judge by', async () => {
    const { nextPrescription } = await import('./progression.ts')
    const cfg = { id: '0043', sets: 3, reps: 8, weight: 60, prog: 'linear', effortOnly: true }
    const S = { unit: 'kg', workouts: [{ d: '2026-02-01', entries: [{ id: '0043', target: { ...cfg }, sets: [1, 2, 3].map(() => ({ w: 60, r: 8, rir: 2, done: true })) }] }] }
    expect(nextPrescription(S, cfg).kind).toBe('off')
    expect(nextPrescription(S, { ...cfg, effortOnly: undefined }).kind).toBe('up')
  })
})

describe('an effort-only session', () => {
  it('starts its work sets with no reps, so nothing hidden counts', async () => {
    const { buildSessionEntries } = await import('./session-start.js')
    const r = { id: 'r1', name: 'R', ex: [{ id: '0025', sets: 3, reps: 10, weight: 60, effortOnly: true }] }
    const [e] = buildSessionEntries({ unit: 'kg', routines: [r], workouts: [], exWeights: {} }, r)
    const work = e.sets.filter(s => !s.warmup)
    expect(work.length).toBe(3)
    expect(work.every(s => s.r === 0)).toBe(true)
  })
})
