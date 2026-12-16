import { describe, it, expect } from 'vitest'
import { plateDiscs, DISC_R_MAX, DISC_R_MIN } from './plate-discs.js'

describe('plateDiscs', () => {
  it('is empty for no plates', () => {
    expect(plateDiscs([])).toEqual([])
    expect(plateDiscs(null)).toEqual([])
  })
  it('puts the heaviest inside and each disc after the last', () => {
    const d = plateDiscs([20, 10, 2.5])
    expect(d.map(x => x.w)).toEqual([20, 10, 2.5])
    expect(d[0].x).toBeLessThan(d[1].x)
    expect(d[1].x).toBeLessThan(d[2].x)
    expect(d[1].x - d[0].x).toBeGreaterThan((d[0].t + d[1].t) / 2 - 1e-9)
  })
  it('clamps the radius and sizes it by weight', () => {
    const d = plateDiscs([45, 20, 5, 1.25])
    expect(d[0].r).toBe(DISC_R_MAX)
    expect(d[1].r).toBe(DISC_R_MAX)
    expect(d[2].r).toBeCloseTo(0.1125, 3)
    expect(d[3].r).toBe(DISC_R_MIN)
    expect(d[3].small).toBe(true)
    expect(d[2].small).toBe(false)
  })
  it('thins a crowded bar to fit the sleeve and keys repeats apart', () => {
    const d = plateDiscs(Array(10).fill(20), 0.26)
    const last = d[9]
    expect(last.x + last.t / 2).toBeLessThanOrEqual(0.26 + 1e-3)
    expect(new Set(d.map(x => x.key)).size).toBe(10)
    expect(d[0].key).toBe('20#1')
  })
})
