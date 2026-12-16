import { describe, expect, it } from 'vitest'
import { plateaus } from './plateau.js'
import { overAndTired } from './fatigue-warning.js'

const today = '2026-12-16'
const day = n => new Date(Date.parse(today + 'T12:00:00Z') - n * 864e5).toISOString().slice(0, 10)
const wk = (n, w, reps) => ({ id: 'w' + n + w, d: day(n), entries: [{ id: 'bench', sets: [{ w, r: reps, done: true }] }] })
const S = ws => ({ unit: 'kg', workouts: ws })

describe('plateaus', () => {
  it('flags a flat lift with a rep-range suggestion', () => {
    const r = plateaus(S([wk(40, 100, 5), wk(30, 100, 5), wk(15, 100, 5), wk(8, 100, 5), wk(2, 100, 5)]), { today })
    expect(r).toHaveLength(1)
    expect(r[0].exId).toBe('bench')
    expect(r[0].suggestion.kind).toBe('range')
  })
  it('ignores a lift that improved recently or has too few sessions', () => {
    expect(plateaus(S([wk(40, 100, 5), wk(30, 100, 5), wk(15, 100, 5), wk(8, 105, 5)]), { today })).toEqual([])
    expect(plateaus(S([wk(40, 100, 5), wk(15, 100, 5), wk(2, 100, 5)]), { today })).toEqual([])
    expect(plateaus(S([wk(40, 100, 5), wk(30, 100, 5), wk(15, 100, 5), wk(8, 100, 5), wk(2, 110, 5)]), { today })).toEqual([])
  })
  it('answers the same for the same state (cached), and a changed state is worked out again', () => {
    const a = S([wk(40, 100, 5), wk(30, 100, 5), wk(15, 100, 5), wk(8, 100, 5), wk(2, 100, 5)])
    expect(plateaus(a, { today })).toBe(plateaus(a, { today }))
    expect(plateaus({ ...a, workouts: [...a.workouts, wk(1, 120, 5)] }, { today })).toEqual([])
  })
  it('overAndTired gives the same answer with a shared memo', () => {
    const a = S([wk(2, 100, 5)])
    const memo = {}
    for (const ids of [['bench'], ['squat'], ['bench', 'squat']]) expect(overAndTired(a, ids, { today, memo })).toEqual(overAndTired(a, ids, { today }))
  })
})
