import { describe, expect, it } from 'vitest'
import { plateaus } from './plateau.js'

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
})
