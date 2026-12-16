import { describe, it, expect } from 'vitest'
import { e1rmSeries } from './onerm.ts'

const w = (d, r) => ({ id: d, d, entries: [{ id: 'bench', sets: [{ w: 100, r, done: true }] }] })

describe('e1rmSeries cache', () => {
  it('repeats the same points, as copies', () => {
    const S = { workouts: [w('2026-01-01', 5), w('2026-01-08', 8)] }
    const a = e1rmSeries(S, 'bench')
    const b = e1rmSeries(S, 'bench')
    expect(b).toEqual(a)
    expect(a).toHaveLength(2)
    expect(b[0]).not.toBe(a[0])
  })
  it('hits per workout object, recomputes when it is replaced', () => {
    const S = { workouts: [w('2026-01-01', 5)] }
    const a = e1rmSeries(S, 'bench')[0].y
    S.workouts[0].entries[0].sets[0].r = 10
    expect(e1rmSeries(S, 'bench')[0].y).toBe(a)
    S.workouts = [w('2026-01-01', 10)]
    expect(e1rmSeries(S, 'bench')[0].y).toBeGreaterThan(a)
  })
  it('keys on the formula', () => {
    const S = { workouts: [w('2026-01-01', 8)] }
    const epley = e1rmSeries(S, 'bench', 'epley')[0].y
    expect(e1rmSeries(S, 'bench', 'brzycki')[0].y).not.toBe(epley)
    expect(e1rmSeries(S, 'bench', 'epley')[0].y).toBe(epley)
  })
})
